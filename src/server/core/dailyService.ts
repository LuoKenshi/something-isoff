import { randomUUID } from 'node:crypto';
import {
  parseRotation,
  rotateDailyManifest,
  ROTATION_VERSION,
} from '../../shared/game/dailyRotation.ts';
import {
  DAILY_FINALIZING_DURATION_SECONDS,
  DAILY_REALITY_COUNT,
  type DailyChallengeIdentity,
} from '../../shared/challenge.ts';
import {
  computeDailyDisplayNumber,
  DAILY_RETENTION_SECONDS,
  dailyChallengeIdFromUtcDate,
  MAX_ACTION_EVENTS_PER_REALITY,
  normalizeDailyEpoch,
  utcDateString,
  type ClientSessionCheckpointPayload,
  type DailyAbandonResponse,
  type DailyAttemptSessionState,
  type DailyAttemptStateView,
  type DailyCheckpointResponse,
  type DailyMode,
  type DailyPausedReason,
  type DailyStartResponse,
  type DailyStatusResponse,
  type DailySubmitRealityRequest,
  type DailySubmitRealityResponse,
  type EngineCheckpointData,
  type RealityActionEvent,
  type StoredRealityTrace,
} from '../../shared/dailyContract.ts';
import {
  evaluateVerifiedReality,
  replayRealityActions,
} from '../../shared/dailyReplayVerifier.ts';
import { DEFAULT_ANOMALY_REGISTRY } from '../../shared/game/anomalyDefinitions.ts';
import { AnomalyEngine } from '../../shared/game/anomalyEngine.ts';
import { BEDROOM_ROOM } from '../../shared/game/bedroomRoom.ts';
import { aggregateSessionEvaluation } from '../../shared/game/deduction.ts';
import type { FacingDirection } from '../../shared/game/movement.ts';
import {
  DEFAULT_CLOCK_START_SECONDS,
  SessionObjectStateStore,
  type RuntimeObjectState,
} from '../../shared/game/objectState.ts';
import type { Point2D } from '../../shared/game/roomTypes.ts';
import {
  generateDailySessionManifest,
  generateStandardInvestigationManifest,
} from '../../shared/game/scenarioGenerator.ts';
import { SCENARIO_NORMAL } from '../../shared/game/scenarios.ts';
import type {
  DraftDeduction,
  RealityEvaluationResult,
  SessionEvaluationSummary,
  SessionManifest,
} from '../../shared/game/sessionTypes.ts';
import {
  leaderboardKey,
  lookupCallerRank,
  officialFinalizedGuardKey,
  readCommunityStats,
  readPersonalStats,
  recordOfficialCompletionMetrics,
  userStatsKey,
} from './dailyRankings.ts';
import { runWatchedTransaction, type RedisStoreAdapter } from './redisStore.ts';

export type DailyCallerIdentity = {
  readonly userId: string | null;
  readonly username: string | null;
  readonly isModerator: boolean;
  readonly postId?: string | null;
};

export type DailyServiceSettings = {
  readonly enforceDailyLockout: boolean;
  readonly dailyEpochUtc: string;
  readonly developerTestingUsers: readonly string[];
  readonly nowProvider?: () => number;
  readonly lookupPostChallenge?: (postId: string) => Promise<{
    readonly challengeId: string;
    readonly utcDate: string;
    readonly displayNumber: number;
  } | null>;
};

export class DailyServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly latestAttempt?: DailyAttemptStateView;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    latestAttempt?: DailyAttemptStateView
  ) {
    super(message);
    this.name = 'DailyServiceError';
    this.statusCode = statusCode;
    this.code = code;
    if (latestAttempt !== undefined) {
      this.latestAttempt = latestAttempt;
    }
  }
}

type StoredManifestRecord = {
  readonly identity: DailyChallengeIdentity;
  readonly manifest: SessionManifest;
  readonly createdAtMs: number;
};

type StoredAttemptRecord = {
  attemptId: string;
  challengeId: string;
  displayNumber: number;
  utcDate: string;
  userId: string;
  username: string;
  mode: DailyMode;
  replayManifest?: SessionManifest;
  status: 'in_progress' | 'completed' | 'abandoned' | 'expired';
  revision: number;
  state: DailyAttemptSessionState;
  currentRealityIndex: number;
  realityElapsedSeconds: number;
  realityRemainingSeconds: number | null;
  finalizingRemainingSeconds: number;
  finalizingDeadlineAtMs: number | null;
  transitionRemainingSeconds: number;
  totalInvestigationSeconds: number;
  paused: boolean;
  pausedReason: DailyPausedReason;
  lastActiveAtMs: number;
  ground: Point2D;
  facing: FacingDirection;
  objects: [string, RuntimeObjectState][];
  draftsByReality: [number, DraftDeduction[]][];
  stableByReality: [number, boolean][];
  lockedResults: RealityEvaluationResult[];
  engine: EngineCheckpointData;
  eventCursorsByReality: Record<number, number>;
  normalClockAtBeginByReality: Record<number, number>;
  completedSummary: SessionEvaluationSummary | null;
  createdAtMs: number;
  updatedAtMs: number;
};

type StoredTraceFile = {
  realities: Record<string, StoredRealityTrace>;
};

export function manifestRedisKey(challengeId: string): string {
  return `daily:manifest:v1:${challengeId}`;
}

export function officialAttemptKey(
  challengeId: string,
  userId: string
): string {
  return `daily:official:v1:${challengeId}:${userId}`;
}

export function devAttemptKey(challengeId: string, userId: string): string {
  return `daily:devAttempt:v1:${challengeId}:${userId}`;
}

export function attemptTraceKey(attemptId: string): string {
  return `daily:trace:v1:${attemptId}`;
}

export function postByIdKey(postId: string): string {
  return `daily:postById:v1:${postId}`;
}

export function isDeveloperTesterIdentity(
  caller: DailyCallerIdentity,
  _settings: DailyServiceSettings
): boolean {
  // Identity comes from Reddit on the server, never the request body or moderator role.
  return (
    Boolean(caller.userId) && caller.username?.toLowerCase() === 'proeplayz'
  );
}

function defaultObjectsEntries(): [string, RuntimeObjectState][] {
  const store = new SessionObjectStateStore(BEDROOM_ROOM);
  return [...store.getAllStates().entries()];
}

function freshNormalEngineCheckpoint(
  clockSeconds = DEFAULT_CLOCK_START_SECONDS
): EngineCheckpointData {
  const engine = new AnomalyEngine(BEDROOM_ROOM, DEFAULT_ANOMALY_REGISTRY);
  engine.loadScenario(SCENARIO_NORMAL);
  engine.preserveNormalClock(clockSeconds);
  return engine.checkpoint();
}

function defaultDraftEntries(): [number, DraftDeduction[]][] {
  return [
    [0, []],
    [1, []],
    [2, []],
  ];
}

function defaultStableEntries(): [number, boolean][] {
  return [
    [0, false],
    [1, false],
    [2, false],
  ];
}

function retentionExpiryDate(nowMs: number): Date {
  return new Date(nowMs + DAILY_RETENTION_SECONDS * 1000);
}

function safeJsonParse<T>(
  raw: string | undefined,
  validator: (value: unknown) => value is T
): T | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validator(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isStoredManifestRecord(value: unknown): value is StoredManifestRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    'identity' in value &&
    'manifest' in value
  );
}

function isStoredAttemptRecord(value: unknown): value is StoredAttemptRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    'attemptId' in value &&
    typeof value.attemptId === 'string' &&
    'challengeId' in value &&
    typeof value.challengeId === 'string' &&
    'status' in value &&
    typeof value.status === 'string' &&
    'revision' in value &&
    typeof value.revision === 'number'
  );
}

function isStoredTraceFile(value: unknown): value is StoredTraceFile {
  return (
    typeof value === 'object' &&
    value !== null &&
    'realities' in value &&
    typeof value.realities === 'object' &&
    value.realities !== null
  );
}

function toAttemptView(
  record: StoredAttemptRecord,
  manifest: SessionManifest,
  nowMs: number
): DailyAttemptStateView {
  manifest = record.replayManifest ?? manifest;
  const realityIdx = record.currentRealityIndex;
  const eventCursor = record.eventCursorsByReality[realityIdx] ?? 0;
  const normalClockAtBegin =
    record.normalClockAtBeginByReality[realityIdx] ??
    DEFAULT_CLOCK_START_SECONDS;
  return {
    attemptId: record.attemptId,
    challengeId: record.challengeId,
    displayNumber: record.displayNumber,
    utcDate: record.utcDate,
    mode: record.mode,
    status: record.status,
    revision: record.revision,
    manifest,
    state: record.state,
    currentRealityIndex: realityIdx,
    realityElapsedSeconds: record.realityElapsedSeconds,
    realityRemainingSeconds: record.realityRemainingSeconds,
    finalizingRemainingSeconds: record.finalizingRemainingSeconds,
    transitionRemainingSeconds: record.transitionRemainingSeconds,
    totalInvestigationSeconds: record.totalInvestigationSeconds,
    paused: record.paused,
    pausedReason: record.pausedReason,
    ground: record.ground,
    facing: record.facing,
    objects: record.objects,
    draftsByReality: record.draftsByReality,
    stableByReality: record.stableByReality,
    lockedResults: record.lockedResults,
    engine: record.engine,
    eventCursor,
    normalClockAtBegin,
    serverNowMs: nowMs,
  };
}

/**
 * Resolves the active today UTC challenge and post-bound challenge (if opened from an older post).
 */
export async function resolveChallengeContext(
  store: RedisStoreAdapter,
  postId: string | null | undefined,
  settings: DailyServiceSettings,
  nowMs: number
): Promise<{
  readonly todayUtcDate: string;
  readonly todayChallengeId: string;
  readonly todayDisplayNumber: number;
  readonly targetUtcDate: string;
  readonly targetChallengeId: string;
  readonly targetDisplayNumber: number;
  readonly isPostExpired: boolean;
}> {
  const epoch = normalizeDailyEpoch(settings.dailyEpochUtc);
  const todayUtcDate = utcDateString(new Date(nowMs));
  const todayChallengeId = dailyChallengeIdFromUtcDate(todayUtcDate);
  const todayDisplayNumber = computeDailyDisplayNumber(todayUtcDate, epoch);

  if (!postId) {
    return {
      todayUtcDate,
      todayChallengeId,
      todayDisplayNumber,
      targetUtcDate: todayUtcDate,
      targetChallengeId: todayChallengeId,
      targetDisplayNumber: todayDisplayNumber,
      isPostExpired: false,
    };
  }

  const cached = safeJsonParse(
    await store.get(postByIdKey(postId)),
    (
      v: unknown
    ): v is {
      challengeId: string;
      utcDate: string;
      displayNumber: number;
    } =>
      typeof v === 'object' &&
      v !== null &&
      'challengeId' in v &&
      typeof v.challengeId === 'string' &&
      'utcDate' in v &&
      typeof v.utcDate === 'string' &&
      'displayNumber' in v &&
      typeof v.displayNumber === 'number'
  );

  if (cached !== null) {
    const expired = cached.challengeId !== todayChallengeId;
    return {
      todayUtcDate,
      todayChallengeId,
      todayDisplayNumber,
      targetUtcDate: cached.utcDate,
      targetChallengeId: cached.challengeId,
      targetDisplayNumber: cached.displayNumber,
      isPostExpired: expired,
    };
  }

  if (settings.lookupPostChallenge) {
    const lookedUp = await settings.lookupPostChallenge(postId);
    if (lookedUp !== null) {
      await store.set(postByIdKey(postId), JSON.stringify(lookedUp), {
        expiration: retentionExpiryDate(nowMs),
      });
      return {
        todayUtcDate,
        todayChallengeId,
        todayDisplayNumber,
        targetUtcDate: lookedUp.utcDate,
        targetChallengeId: lookedUp.challengeId,
        targetDisplayNumber: lookedUp.displayNumber,
        isPostExpired: lookedUp.challengeId !== todayChallengeId,
      };
    }
  }

  return {
    todayUtcDate,
    todayChallengeId,
    todayDisplayNumber,
    targetUtcDate: todayUtcDate,
    targetChallengeId: todayChallengeId,
    targetDisplayNumber: todayDisplayNumber,
    isPostExpired: false,
  };
}

/**
 * Ensures an immutable server-side SessionManifest exists for `utcDate` in Redis.
 * Uses WATCH + NX so concurrent midnight/first-load callers converge on the exact same manifest.
 */
export async function ensureDailyManifest(
  store: RedisStoreAdapter,
  utcDate: string,
  settings: DailyServiceSettings,
  nowMs: number = settings.nowProvider ? settings.nowProvider() : Date.now()
): Promise<StoredManifestRecord> {
  const challengeId = dailyChallengeIdFromUtcDate(utcDate);
  const key = manifestRedisKey(challengeId);
  const existing = safeJsonParse(await store.get(key), isStoredManifestRecord);
  if (existing !== null) {
    return existing;
  }

  const rotationKey = 'daily:rotation:v1';
  return runWatchedTransaction(store, [key, rotationKey], async (tx) => {
    const raced = safeJsonParse(await store.get(key), isStoredManifestRecord);
    if (raced) return { abort: true, result: raced };
    const rotation = parseRotation(await store.get(rotationKey), utcDate);
    const latestPublished = Object.values(rotation.lastSeen).sort().at(-1);
    if (latestPublished && utcDate < latestPublished) {
      throw new DailyServiceError(
        410,
        'HISTORICAL_MANIFEST_UNAVAILABLE',
        "This past mystery is unavailable. Open today's official post."
      );
    }
    const template = generateDailySessionManifest({
      challengeId,
      utcDate,
      displayNumber: computeDailyDisplayNumber(
        utcDate,
        normalizeDailyEpoch(settings.dailyEpochUtc)
      ),
      seed: `sio:${challengeId}`,
      generatorVersion: ROTATION_VERSION,
    });
    const { manifest, state } = rotateDailyManifest(
      template,
      rotation,
      utcDate
    );
    if (!manifest.dailyIdentity) throw new Error('Daily identity missing');
    const createdRecord: StoredManifestRecord = {
      identity: manifest.dailyIdentity,
      manifest,
      createdAtMs: nowMs,
    };
    await tx.multi();
    // Neither official manifests nor the deck expire: published days must never regenerate.
    await tx.set(key, JSON.stringify(createdRecord));
    await tx.set(rotationKey, JSON.stringify(state));
    return { result: createdRecord };
  });
}

async function readTraceFile(
  store: RedisStoreAdapter,
  attemptId: string
): Promise<StoredTraceFile> {
  const parsed = safeJsonParse(
    await store.get(attemptTraceKey(attemptId)),
    isStoredTraceFile
  );
  return parsed ?? { realities: {} };
}

async function writeTraceFile(
  store: RedisStoreAdapter,
  attemptId: string,
  trace: StoredTraceFile,
  nowMs: number
): Promise<void> {
  await store.set(attemptTraceKey(attemptId), JSON.stringify(trace), {
    expiration: retentionExpiryDate(nowMs),
  });
}

function mergeEventsForReality(
  trace: StoredTraceFile,
  realityIndex: number,
  incomingEvents: readonly RealityActionEvent[],
  expectedCursor: number | undefined,
  normalClockAtBegin: number | undefined,
  initialObjects: readonly [string, RuntimeObjectState][] | undefined
): { readonly nextTrace: StoredTraceFile; readonly newCursor: number } {
  const key = String(realityIndex);
  const current = trace.realities[key] ?? {
    normalClockAtBegin: normalClockAtBegin ?? DEFAULT_CLOCK_START_SECONDS,
    initialObjects: initialObjects ?? defaultObjectsEntries(),
    events: [],
  };

  const existingLen = current.events.length;
  let appendSlice = incomingEvents;
  if (expectedCursor !== undefined && expectedCursor < existingLen) {
    const overlap = existingLen - expectedCursor;
    appendSlice =
      overlap >= incomingEvents.length ? [] : incomingEvents.slice(overlap);
  }

  const remainingBudget = Math.max(
    0,
    MAX_ACTION_EVENTS_PER_REALITY - existingLen
  );
  const clampedAppend = appendSlice.slice(0, remainingBudget);
  const combined =
    clampedAppend.length > 0
      ? [...current.events, ...clampedAppend]
      : current.events;

  const updatedReality: StoredRealityTrace = {
    normalClockAtBegin:
      current.events.length === 0 && normalClockAtBegin !== undefined
        ? normalClockAtBegin
        : current.normalClockAtBegin,
    initialObjects:
      current.events.length === 0 && initialObjects !== undefined
        ? initialObjects
        : current.initialObjects,
    events: combined,
  };

  return {
    nextTrace: {
      realities: {
        ...trace.realities,
        [key]: updatedReality,
      },
    },
    newCursor: combined.length,
  };
}

function buildRealityDraftsForIndex(
  record: StoredAttemptRecord,
  realityIndex: number
): DraftDeduction[] {
  const entry = record.draftsByReality.find(([idx]) => idx === realityIndex);
  return entry ? entry[1] : [];
}

function readStableFlagForIndex(
  record: StoredAttemptRecord,
  realityIndex: number
): boolean {
  const entry = record.stableByReality.find(([idx]) => idx === realityIndex);
  return entry ? entry[1] : false;
}

async function lockCurrentRealityServerSide(params: {
  readonly store: RedisStoreAdapter;
  readonly record: StoredAttemptRecord;
  readonly manifest: SessionManifest;
  readonly realityIndex: number;
  readonly timedOut: boolean;
  readonly durationUsedSeconds: number;
  readonly declaredStable: boolean;
  readonly drafts: readonly DraftDeduction[];
  readonly trace: StoredTraceFile;
  readonly nowMs: number;
}): Promise<{
  readonly lockedResult: RealityEvaluationResult;
  readonly completedNow: boolean;
  readonly personalStats: Awaited<ReturnType<typeof readPersonalStats>> | null;
  readonly communityStats: Awaited<
    ReturnType<typeof readCommunityStats>
  > | null;
  readonly rank: number | null;
  readonly totalParticipants: number;
}> {
  const { record, realityIndex, nowMs } = params;
  const manifest = record.replayManifest ?? params.manifest;
  const alreadyLocked = record.lockedResults.find(
    (r) => r.realityIndex === realityIndex
  );
  if (alreadyLocked !== undefined) {
    return {
      lockedResult: alreadyLocked,
      completedNow: record.status === 'completed',
      personalStats: null,
      communityStats: null,
      rank: null,
      totalParticipants: 0,
    };
  }

  const config = manifest.realities[realityIndex];
  if (!config) {
    throw new DailyServiceError(
      400,
      'INVALID_REALITY_INDEX',
      'Invalid reality index.'
    );
  }

  const realityTrace = params.trace.realities[String(realityIndex)];
  const replay = replayRealityActions({
    room: BEDROOM_ROOM,
    registry: DEFAULT_ANOMALY_REGISTRY,
    scenario: config.scenario,
    normalClockAtBegin:
      realityTrace?.normalClockAtBegin ??
      record.normalClockAtBeginByReality[realityIndex] ??
      DEFAULT_CLOCK_START_SECONDS,
    initialObjects: realityTrace?.initialObjects ?? record.objects,
    events: realityTrace?.events ?? [],
    durationUsedSeconds: params.durationUsedSeconds,
    maxDurationSeconds: config.durationSeconds,
  });

  const lockedResult = evaluateVerifiedReality({
    realityIndex,
    realityLabel: config.label,
    scenario: config.scenario,
    durationUsedSeconds: params.durationUsedSeconds,
    timedOut: params.timedOut,
    declaredStable: params.declaredStable,
    drafts: params.drafts,
    replay,
    registry: DEFAULT_ANOMALY_REGISTRY,
  });

  record.lockedResults = [...record.lockedResults, lockedResult];

  const nextRealityIndex = realityIndex + 1;
  if (nextRealityIndex < manifest.realities.length) {
    const nextConfig = manifest.realities[nextRealityIndex];
    record.currentRealityIndex = nextRealityIndex;
    record.state = 'orientation';
    record.realityElapsedSeconds = 0;
    record.realityRemainingSeconds = nextConfig?.durationSeconds ?? null;
    record.finalizingRemainingSeconds = 0;
    record.finalizingDeadlineAtMs = null;
    record.transitionRemainingSeconds = 0;
    record.paused = false;
    record.pausedReason = 'none';
    record.ground = { ...BEDROOM_ROOM.playerSpawn };
    record.facing = 's';
    record.objects = defaultObjectsEntries();
    record.engine = freshNormalEngineCheckpoint();
    record.eventCursorsByReality[nextRealityIndex] = 0;
    record.lastActiveAtMs = nowMs;
    record.updatedAtMs = nowMs;
    return {
      lockedResult,
      completedNow: false,
      personalStats: null,
      communityStats: null,
      rank: null,
      totalParticipants: 0,
    };
  }

  // Final reality locked -> complete full session server-side
  const summary = aggregateSessionEvaluation({
    sessionId: manifest.id,
    sessionLabel: manifest.label,
    mode: manifest.mode,
    status: 'completed',
    totalRealities: manifest.realities.length,
    totalInvestigationSeconds: record.totalInvestigationSeconds,
    realityResults: record.lockedResults,
  });

  record.status = 'completed';
  record.completedSummary = summary;
  record.paused = false;
  record.pausedReason = 'none';
  record.finalizingRemainingSeconds = 0;
  record.finalizingDeadlineAtMs = null;
  record.lastActiveAtMs = nowMs;
  record.updatedAtMs = nowMs;

  if (record.mode === 'official') {
    const recorded = await recordOfficialCompletionMetrics({
      store: params.store,
      challengeId: record.challengeId,
      utcDate: record.utcDate,
      userId: record.userId,
      username: record.username,
      summary,
      completedAtMs: nowMs,
    });
    const lookup = await lookupCallerRank(
      params.store,
      record.challengeId,
      record.userId
    );
    return {
      lockedResult,
      completedNow: true,
      personalStats: recorded.personalStats,
      communityStats: recorded.communityStats,
      rank: lookup.rank,
      totalParticipants: lookup.totalParticipants,
    };
  }

  return {
    lockedResult,
    completedNow: true,
    personalStats: await readPersonalStats(params.store, record.userId),
    communityStats: await readCommunityStats(params.store, record.challengeId),
    rank: null,
    totalParticipants: 0,
  };
}

/**
 * Advances server-authoritative timers across paused states, unpaused investigation,
 * unpausable 30s finalization wall-clock deadline, and UTC midnight expiry.
 */
async function advanceAttemptAuthoritativeClock(params: {
  readonly store: RedisStoreAdapter;
  readonly record: StoredAttemptRecord;
  readonly manifest: SessionManifest;
  readonly todayUtcDate: string;
  readonly nowMs: number;
}): Promise<{
  readonly mutated: boolean;
  readonly autoLockedReality?: RealityEvaluationResult;
  readonly completedNow: boolean;
  readonly personalStats?: Awaited<ReturnType<typeof readPersonalStats>> | null;
  readonly communityStats?: Awaited<
    ReturnType<typeof readCommunityStats>
  > | null;
  readonly rank?: number | null;
  readonly totalParticipants?: number;
}> {
  const { record, todayUtcDate, nowMs } = params;
  const manifest = record.replayManifest ?? params.manifest;
  if (record.status !== 'in_progress') {
    return { mutated: false, completedNow: false };
  }

  if (todayUtcDate !== record.utcDate) {
    record.status = 'expired';
    record.paused = false;
    record.pausedReason = 'none';
    record.revision += 1;
    record.updatedAtMs = nowMs;
    return { mutated: true, completedNow: false };
  }

  let mutated = false;
  const elapsedWallSec = Math.max(0, (nowMs - record.lastActiveAtMs) / 1000);
  const config = manifest.realities[record.currentRealityIndex];
  const realityDuration = config?.durationSeconds ?? 120;

  if (record.state === 'reality_transition' && elapsedWallSec > 0) {
    mutated = true;
    const rem = record.transitionRemainingSeconds - elapsedWallSec;
    if (rem <= 0) {
      const nextIndex = record.currentRealityIndex + 1;
      if (nextIndex < manifest.realities.length) {
        const nextConfig = manifest.realities[nextIndex];
        record.currentRealityIndex = nextIndex;
        record.state = 'orientation';
        record.realityElapsedSeconds = 0;
        record.realityRemainingSeconds = nextConfig?.durationSeconds ?? 120;
        record.finalizingRemainingSeconds = 0;
        record.finalizingDeadlineAtMs = null;
        record.transitionRemainingSeconds = 0;
        record.paused = false;
        record.pausedReason = 'none';
        record.ground = { ...BEDROOM_ROOM.playerSpawn };
        record.facing = 's';
        record.objects = defaultObjectsEntries();
        record.engine = freshNormalEngineCheckpoint();
        record.eventCursorsByReality[nextIndex] = 0;
      }
    } else {
      record.transitionRemainingSeconds = rem;
    }
  } else if (
    record.state === 'investigating' &&
    !record.paused &&
    elapsedWallSec > 0
  ) {
    mutated = true;
    const prevRem = record.realityRemainingSeconds ?? realityDuration;
    const consumed = Math.min(prevRem, elapsedWallSec);
    record.realityElapsedSeconds = Math.min(
      realityDuration,
      record.realityElapsedSeconds + consumed
    );
    record.totalInvestigationSeconds += consumed;
    const nextRem = prevRem - elapsedWallSec;
    if (nextRem <= 0) {
      const overflowSec = Math.max(0, elapsedWallSec - prevRem);
      record.state = 'finalizing_deductions';
      record.realityRemainingSeconds = 0;
      record.finalizingDeadlineAtMs =
        record.lastActiveAtMs +
        prevRem * 1000 +
        DAILY_FINALIZING_DURATION_SECONDS * 1000;
      record.finalizingRemainingSeconds = Math.max(
        0,
        DAILY_FINALIZING_DURATION_SECONDS - overflowSec
      );
      record.paused = false;
      record.pausedReason = 'none';
    } else {
      record.realityRemainingSeconds = nextRem;
    }
  }

  let autoLockedReality: RealityEvaluationResult | undefined;
  let completedNow = false;
  let personalStats: Awaited<ReturnType<typeof readPersonalStats>> | null =
    null;
  let communityStats: Awaited<ReturnType<typeof readCommunityStats>> | null =
    null;
  let rank: number | null = null;
  let totalParticipants = 0;

  if (record.state === 'finalizing_deductions') {
    const deadline =
      record.finalizingDeadlineAtMs ??
      record.lastActiveAtMs + record.finalizingRemainingSeconds * 1000;
    const remFin = Math.max(0, (deadline - nowMs) / 1000);
    if (Math.abs(remFin - record.finalizingRemainingSeconds) > 0.01) {
      mutated = true;
    }
    record.finalizingRemainingSeconds = remFin;
    if (remFin <= 0) {
      const trace = await readTraceFile(params.store, record.attemptId);
      const lockOutcome = await lockCurrentRealityServerSide({
        store: params.store,
        record,
        manifest,
        realityIndex: record.currentRealityIndex,
        timedOut: true,
        durationUsedSeconds: realityDuration,
        declaredStable: readStableFlagForIndex(
          record,
          record.currentRealityIndex
        ),
        drafts: buildRealityDraftsForIndex(record, record.currentRealityIndex),
        trace,
        nowMs,
      });
      autoLockedReality = lockOutcome.lockedResult;
      completedNow = lockOutcome.completedNow;
      personalStats = lockOutcome.personalStats;
      communityStats = lockOutcome.communityStats;
      rank = lockOutcome.rank;
      totalParticipants = lockOutcome.totalParticipants;
      mutated = true;
    }
  }

  if (elapsedWallSec > 0) {
    record.lastActiveAtMs = nowMs;
  }

  if (mutated) {
    record.revision += 1;
    record.updatedAtMs = nowMs;
  }

  return {
    mutated,
    ...(autoLockedReality !== undefined ? { autoLockedReality } : {}),
    completedNow,
    personalStats,
    communityStats,
    rank,
    totalParticipants,
  };
}

function readAttemptRecordKeysForUser(
  challengeId: string,
  userId: string
): { readonly officialKey: string; readonly devKey: string } {
  return {
    officialKey: officialAttemptKey(challengeId, userId),
    devKey: devAttemptKey(challengeId, userId),
  };
}

async function loadBestAttempts(
  store: RedisStoreAdapter,
  challengeId: string,
  userId: string
): Promise<{
  readonly official: StoredAttemptRecord | null;
  readonly dev: StoredAttemptRecord | null;
}> {
  const { officialKey, devKey } = readAttemptRecordKeysForUser(
    challengeId,
    userId
  );
  const [rawOfficial, rawDev] = await Promise.all([
    store.get(officialKey),
    store.get(devKey),
  ]);
  return {
    official: safeJsonParse(rawOfficial, isStoredAttemptRecord),
    dev: safeJsonParse(rawDev, isStoredAttemptRecord),
  };
}

/**
 * Returns authoritative status for the active day (or expired historical post).
 */
export async function getDailyStatus(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
}): Promise<DailyStatusResponse> {
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );
  const isDeveloperTester = isDeveloperTesterIdentity(
    params.caller,
    params.settings
  );
  const lockoutEnforced = true;

  const manifestRec = await ensureDailyManifest(
    params.store,
    context.targetUtcDate,
    params.settings,
    nowMs
  );
  const communityStats = await readCommunityStats(
    params.store,
    context.targetChallengeId
  );

  if (!params.caller.userId) {
    return {
      todayChallengeId: context.todayChallengeId,
      todayDisplayNumber: context.todayDisplayNumber,
      todayUtcDate: context.todayUtcDate,
      targetChallengeId: context.targetChallengeId,
      targetDisplayNumber: context.targetDisplayNumber,
      targetUtcDate: context.targetUtcDate,
      isPostExpired: context.isPostExpired,
      isAuthenticated: false,
      username: params.caller.username,
      isDeveloperTester: false,
      lockoutEnforced,
      hasActiveAttempt: false,
      activeAttempt: null,
      completedSummary: null,
      completedAttemptMode: null,
      completedRank: null,
      completedTotalParticipants: communityStats.completions,
      personalStats: null,
      communityStats,
      canPlayOfficial: false,
      canPlayDevReplay: false,
      nextMysteryMessage: context.isPostExpired
        ? 'This Daily Mystery has ended.'
        : null,
    };
  }

  const userId = params.caller.userId;
  const personalStats = await readPersonalStats(params.store, userId);
  const { official, dev } = await loadBestAttempts(
    params.store,
    context.targetChallengeId,
    userId
  );

  let activeRecord: StoredAttemptRecord | null = null;
  let activeKey: string | null = null;
  if (isDeveloperTester && dev !== null && dev.status === 'in_progress') {
    activeRecord = dev;
    activeKey = devAttemptKey(context.targetChallengeId, userId);
  } else if (official !== null && official.status === 'in_progress') {
    activeRecord = official;
    activeKey = officialAttemptKey(context.targetChallengeId, userId);
  }

  if (activeRecord !== null && activeKey !== null) {
    const adv = await advanceAttemptAuthoritativeClock({
      store: params.store,
      record: activeRecord,
      manifest: manifestRec.manifest,
      todayUtcDate: context.todayUtcDate,
      nowMs,
    });
    if (adv.mutated) {
      await params.store.set(activeKey, JSON.stringify(activeRecord), {
        expiration: retentionExpiryDate(nowMs),
      });
    }
  }

  const activeAttemptView =
    activeRecord !== null && activeRecord.status === 'in_progress'
      ? toAttemptView(activeRecord, manifestRec.manifest, nowMs)
      : null;

  let completedSummary: SessionEvaluationSummary | null = null;
  let completedAttemptMode: DailyMode | null = null;
  if (
    isDeveloperTester &&
    dev !== null &&
    dev.status === 'completed' &&
    dev.completedSummary
  ) {
    completedSummary = dev.completedSummary;
    completedAttemptMode = 'dev-replay';
  }
  if (
    official !== null &&
    official.status === 'completed' &&
    official.completedSummary
  ) {
    completedSummary = official.completedSummary;
    completedAttemptMode = 'official';
  }

  const rankLookup =
    official !== null && official.status === 'completed'
      ? await lookupCallerRank(params.store, context.targetChallengeId, userId)
      : {
          rank: null,
          score: null,
          totalParticipants: communityStats.completions,
        };

  const officialDone =
    official !== null &&
    (official.status === 'completed' ||
      official.status === 'abandoned' ||
      official.status === 'expired');

  const canPlayOfficial =
    !context.isPostExpired && !officialDone && activeAttemptView === null;
  const canPlayDevReplay =
    !context.isPostExpired && officialDone && isDeveloperTester;

  let nextMysteryMessage: string | null = null;
  if (context.isPostExpired) {
    nextMysteryMessage =
      'This Daily Mystery has ended. Open today’s post for the latest mystery.';
  } else if (officialDone && !canPlayDevReplay && activeAttemptView === null) {
    nextMysteryMessage = 'Next mystery arrives at 00:00 UTC.';
  }

  return {
    todayChallengeId: context.todayChallengeId,
    todayDisplayNumber: context.todayDisplayNumber,
    todayUtcDate: context.todayUtcDate,
    targetChallengeId: context.targetChallengeId,
    targetDisplayNumber: context.targetDisplayNumber,
    targetUtcDate: context.targetUtcDate,
    isPostExpired: context.isPostExpired,
    isAuthenticated: true,
    username: params.caller.username,
    isDeveloperTester,
    lockoutEnforced,
    hasActiveAttempt: activeAttemptView !== null,
    activeAttempt: activeAttemptView,
    completedSummary,
    completedAttemptMode,
    completedRank: rankLookup.rank,
    completedTotalParticipants: rankLookup.totalParticipants,
    personalStats,
    communityStats,
    canPlayOfficial,
    canPlayDevReplay,
    nextMysteryMessage,
  };
}

/**
 * Starts or resumes the player's attempt for today's Daily Mystery.
 * Serialized with Redis WATCH transactions to prevent duplicate official attempts.
 */
export async function startOrResumeDailyAttempt(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
  readonly requestedMode?: DailyMode;
}): Promise<DailyStartResponse> {
  if (!params.caller.userId) {
    throw new DailyServiceError(
      401,
      'AUTH_REQUIRED',
      'Sign in to Reddit to investigate the Daily Mystery.'
    );
  }
  const userId = params.caller.userId;
  const username = params.caller.username ?? userId;
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );

  if (context.isPostExpired) {
    throw new DailyServiceError(
      410,
      'POST_EXPIRED',
      'This Daily Mystery has ended. Open today’s Daily Mystery post to play.'
    );
  }

  const manifestRec = await ensureDailyManifest(
    params.store,
    context.todayUtcDate,
    params.settings,
    nowMs
  );
  const { officialKey, devKey } = readAttemptRecordKeysForUser(
    context.todayChallengeId,
    userId
  );
  const isTester = isDeveloperTesterIdentity(params.caller, params.settings);
  const canDevReplay = isTester;
  if (params.requestedMode === 'dev-replay' && !canDevReplay)
    throw new DailyServiceError(
      403,
      'DEV_REPLAY_FORBIDDEN',
      'Developer replay mode is disabled.'
    );

  const outcome = await runWatchedTransaction(
    params.store,
    [officialKey, devKey],
    async (tx) => {
      const [rawOfficial, rawDev] = await Promise.all([
        params.store.get(officialKey),
        params.store.get(devKey),
      ]);
      const existingOfficial = safeJsonParse(
        rawOfficial,
        isStoredAttemptRecord
      );
      const existingDev = safeJsonParse(rawDev, isStoredAttemptRecord);

      if (
        canDevReplay &&
        params.requestedMode !== 'official' &&
        existingDev &&
        existingDev.status === 'in_progress'
      ) {
        const adv = await advanceAttemptAuthoritativeClock({
          store: params.store,
          record: existingDev,
          manifest: manifestRec.manifest,
          todayUtcDate: context.todayUtcDate,
          nowMs,
        });
        if (existingDev.status === 'in_progress') {
          if (adv.mutated) {
            await tx.multi();
            await tx.set(devKey, JSON.stringify(existingDev), {
              expiration: retentionExpiryDate(nowMs),
            });
          }
          return {
            abort: !adv.mutated,
            result: {
              created: false,
              attempt: toAttemptView(existingDev, manifestRec.manifest, nowMs),
            },
          };
        }
      }

      if (
        params.requestedMode !== 'dev-replay' &&
        existingOfficial &&
        existingOfficial.status === 'in_progress'
      ) {
        const adv = await advanceAttemptAuthoritativeClock({
          store: params.store,
          record: existingOfficial,
          manifest: manifestRec.manifest,
          todayUtcDate: context.todayUtcDate,
          nowMs,
        });
        if (existingOfficial.status === 'in_progress') {
          if (adv.mutated) {
            await tx.multi();
            await tx.set(officialKey, JSON.stringify(existingOfficial), {
              expiration: retentionExpiryDate(nowMs),
            });
          }
          return {
            abort: !adv.mutated,
            result: {
              created: false,
              attempt: toAttemptView(
                existingOfficial,
                manifestRec.manifest,
                nowMs
              ),
            },
          };
        }
      }

      let modeToCreate: DailyMode = 'official';
      let targetKey = officialKey;
      if (existingOfficial !== null) {
        if (params.requestedMode === 'official' || !canDevReplay) {
          throw new DailyServiceError(
            409,
            'DAILY_LOCKED',
            'Next mystery arrives at 00:00 UTC.'
          );
        }
        modeToCreate = 'dev-replay';
        targetKey = devKey;
      } else if (params.requestedMode === 'dev-replay') {
        if (!canDevReplay) {
          throw new DailyServiceError(
            403,
            'DEV_REPLAY_FORBIDDEN',
            'Developer replay mode is disabled.'
          );
        }
        modeToCreate = 'dev-replay';
        targetKey = devKey;
      }

      const attemptId = randomUUID();
      const firstDuration =
        manifestRec.manifest.realities[0]?.durationSeconds ?? 120;
      const freshAttempt: StoredAttemptRecord = {
        attemptId,
        challengeId: context.todayChallengeId,
        displayNumber: context.todayDisplayNumber,
        utcDate: context.todayUtcDate,
        userId,
        username,
        mode: modeToCreate,
        ...(modeToCreate === 'dev-replay'
          ? {
              replayManifest: generateStandardInvestigationManifest(
                `dev:${attemptId}`
              ),
            }
          : {}),
        status: 'in_progress',
        revision: 1,
        state: 'orientation',
        currentRealityIndex: 0,
        realityElapsedSeconds: 0,
        realityRemainingSeconds: firstDuration,
        finalizingRemainingSeconds: 0,
        finalizingDeadlineAtMs: null,
        transitionRemainingSeconds: 0,
        totalInvestigationSeconds: 0,
        paused: false,
        pausedReason: 'none',
        lastActiveAtMs: nowMs,
        ground: { ...BEDROOM_ROOM.playerSpawn },
        facing: 's',
        objects: defaultObjectsEntries(),
        draftsByReality: defaultDraftEntries(),
        stableByReality: defaultStableEntries(),
        lockedResults: [],
        engine: freshNormalEngineCheckpoint(),
        eventCursorsByReality: { 0: 0 },
        normalClockAtBeginByReality: {},
        completedSummary: null,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      await tx.multi();
      await tx.set(targetKey, JSON.stringify(freshAttempt), {
        expiration: retentionExpiryDate(nowMs),
      });
      await tx.set(
        attemptTraceKey(attemptId),
        JSON.stringify({ realities: {} }),
        { expiration: retentionExpiryDate(nowMs) }
      );

      return {
        result: {
          created: true,
          attempt: toAttemptView(freshAttempt, manifestRec.manifest, nowMs),
        },
      };
    }
  );

  return outcome;
}

function attachLatestView(
  err: DailyServiceError,
  record: StoredAttemptRecord | null,
  manifest: SessionManifest | null,
  nowMs: number
): DailyServiceError {
  if (record && manifest) {
    return new DailyServiceError(
      err.statusCode,
      err.code,
      err.message,
      toAttemptView(record, manifest, nowMs)
    );
  }
  return err;
}

async function findAttemptByIdOrThrow(params: {
  readonly store: RedisStoreAdapter;
  readonly challengeId: string;
  readonly userId: string;
  readonly attemptId: string;
  readonly manifest: SessionManifest;
  readonly nowMs: number;
}): Promise<{ readonly key: string; readonly record: StoredAttemptRecord }> {
  const { official, dev } = await loadBestAttempts(
    params.store,
    params.challengeId,
    params.userId
  );
  if (dev && dev.attemptId === params.attemptId) {
    return {
      key: devAttemptKey(params.challengeId, params.userId),
      record: dev,
    };
  }
  if (official && official.attemptId === params.attemptId) {
    return {
      key: officialAttemptKey(params.challengeId, params.userId),
      record: official,
    };
  }
  const latest =
    (dev && dev.status === 'in_progress' ? dev : null) ??
    (official && official.status === 'in_progress' ? official : null) ??
    dev ??
    official;
  throw attachLatestView(
    new DailyServiceError(
      409,
      'ATTEMPT_SUPERSEDED',
      'Another session replaced or closed this investigation.'
    ),
    latest,
    params.manifest,
    params.nowMs
  );
}

/**
 * Persists incremental checkpoint, drafts, action events, and transition/pause sync.
 * Enforces monotonic revision conflict checks and server-authoritative clocks.
 */
export async function checkpointDailyAttempt(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
  readonly payload: ClientSessionCheckpointPayload;
}): Promise<DailyCheckpointResponse> {
  if (!params.caller.userId) {
    throw new DailyServiceError(
      401,
      'AUTH_REQUIRED',
      'Authentication required.'
    );
  }
  const userId = params.caller.userId;
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );
  const manifestRec = await ensureDailyManifest(
    params.store,
    context.targetUtcDate,
    params.settings,
    nowMs
  );

  const located = await findAttemptByIdOrThrow({
    store: params.store,
    challengeId: context.targetChallengeId,
    userId,
    attemptId: params.payload.attemptId,
    manifest: manifestRec.manifest,
    nowMs,
  });

  if (
    located.record.mode === 'dev-replay' &&
    !isDeveloperTesterIdentity(params.caller, params.settings)
  )
    throw new DailyServiceError(
      403,
      'DEV_REPLAY_FORBIDDEN',
      'Developer replay mode is disabled.'
    );
  const attemptManifest = located.record.replayManifest ?? manifestRec.manifest;

  return runWatchedTransaction<DailyCheckpointResponse>(
    params.store,
    [located.key],
    async (tx) => {
      const fresh = safeJsonParse(
        await params.store.get(located.key),
        isStoredAttemptRecord
      );
      if (!fresh || fresh.attemptId !== params.payload.attemptId) {
        throw attachLatestView(
          new DailyServiceError(
            409,
            'ATTEMPT_SUPERSEDED',
            'Session replaced by another device.'
          ),
          fresh,
          attemptManifest,
          nowMs
        );
      }

      if (params.payload.revision !== fresh.revision) {
        throw attachLatestView(
          new DailyServiceError(
            409,
            'REVISION_CONFLICT',
            'Your session progressed in another tab or device.'
          ),
          fresh,
          attemptManifest,
          nowMs
        );
      }

      const adv = await advanceAttemptAuthoritativeClock({
        store: params.store,
        record: fresh,
        manifest: attemptManifest,
        todayUtcDate: context.todayUtcDate,
        nowMs,
      });

      if (fresh.status !== 'in_progress') {
        await tx.multi();
        await tx.set(located.key, JSON.stringify(fresh), {
          expiration: retentionExpiryDate(nowMs),
        });
        const latestView = toAttemptView(fresh, attemptManifest, nowMs);
        return {
          result: {
            ok: true,
            revision: fresh.revision,
            serverNowMs: nowMs,
            eventCursor: latestView.eventCursor,
            attempt: latestView,
            ...(adv.autoLockedReality !== undefined
              ? { autoLockedReality: adv.autoLockedReality }
              : {}),
            ...(fresh.completedSummary !== null
              ? {
                  completedSummary: fresh.completedSummary,
                  completedRank: adv.rank ?? null,
                  completedTotalParticipants: adv.totalParticipants ?? 0,
                  personalStats: adv.personalStats ?? null,
                  communityStats: adv.communityStats ?? null,
                }
              : {}),
          },
        };
      }

      const lockedIndices = new Set(
        fresh.lockedResults.map((item) => item.realityIndex)
      );
      const trace = await readTraceFile(params.store, fresh.attemptId);
      const targetReality = fresh.currentRealityIndex;
      const realityDuration =
        attemptManifest.realities[targetReality]?.durationSeconds ?? 120;

      // Allow orientation -> investigating or investigating -> finalizing_deductions if aligned
      if (
        params.payload.currentRealityIndex === targetReality &&
        !lockedIndices.has(targetReality)
      ) {
        if (
          fresh.state === 'orientation' &&
          params.payload.state === 'investigating'
        ) {
          fresh.state = 'investigating';
          fresh.realityElapsedSeconds = Math.min(
            1,
            Math.max(0, params.payload.realityElapsedSeconds)
          );
          fresh.realityRemainingSeconds = Math.max(
            0,
            realityDuration - fresh.realityElapsedSeconds
          );
          fresh.normalClockAtBeginByReality[targetReality] =
            params.payload.normalClockAtBegin ?? DEFAULT_CLOCK_START_SECONDS;
          fresh.lastActiveAtMs = nowMs;
        } else if (
          fresh.state === 'investigating' &&
          params.payload.state === 'finalizing_deductions' &&
          (fresh.realityRemainingSeconds ?? realityDuration) <= 1.5
        ) {
          fresh.state = 'finalizing_deductions';
          fresh.realityRemainingSeconds = 0;
          fresh.realityElapsedSeconds = realityDuration;
          fresh.finalizingDeadlineAtMs =
            nowMs + DAILY_FINALIZING_DURATION_SECONDS * 1000;
          fresh.finalizingRemainingSeconds = DAILY_FINALIZING_DURATION_SECONDS;
          fresh.paused = false;
          fresh.pausedReason = 'none';
        }

        if (
          fresh.state === 'investigating' &&
          params.payload.realityRemainingSeconds !== null
        ) {
          // Server clock is upper bound; accept tighter remaining seconds cleanly
          const currentServerRem =
            fresh.realityRemainingSeconds ?? realityDuration;
          fresh.realityRemainingSeconds = Math.max(
            0,
            Math.min(currentServerRem, params.payload.realityRemainingSeconds)
          );
          fresh.realityElapsedSeconds = Math.min(
            realityDuration,
            Math.max(
              fresh.realityElapsedSeconds,
              realityDuration - fresh.realityRemainingSeconds
            )
          );
        }

        fresh.paused =
          fresh.state === 'finalizing_deductions'
            ? false
            : params.payload.paused;
        fresh.pausedReason =
          fresh.state === 'finalizing_deductions'
            ? 'none'
            : params.payload.pausedReason;
        fresh.ground = params.payload.ground;
        fresh.facing = params.payload.facing;
        fresh.objects = [...params.payload.objects];
        fresh.engine = params.payload.engine;

        // Preserve already-locked reality drafts; accept updates only for unlocked realities
        const mergedDrafts: [number, DraftDeduction[]][] = [];
        const mergedStable: [number, boolean][] = [];
        for (let idx = 0; idx < DAILY_REALITY_COUNT; idx += 1) {
          if (lockedIndices.has(idx)) {
            mergedDrafts.push([idx, buildRealityDraftsForIndex(fresh, idx)]);
            mergedStable.push([idx, readStableFlagForIndex(fresh, idx)]);
          } else {
            const dEntry = params.payload.draftsByReality.find(
              ([rowIdx]) => rowIdx === idx
            );
            const sEntry = params.payload.stableByReality.find(
              ([rowIdx]) => rowIdx === idx
            );
            mergedDrafts.push([
              idx,
              dEntry ? [...dEntry[1]] : buildRealityDraftsForIndex(fresh, idx),
            ]);
            mergedStable.push([
              idx,
              sEntry ? sEntry[1] : readStableFlagForIndex(fresh, idx),
            ]);
          }
        }
        fresh.draftsByReality = mergedDrafts;
        fresh.stableByReality = mergedStable;

        const mergedTrace = mergeEventsForReality(
          trace,
          targetReality,
          params.payload.deltaEvents,
          params.payload.eventCursor,
          params.payload.normalClockAtBegin,
          params.payload.objects
        );
        fresh.eventCursorsByReality[targetReality] = mergedTrace.newCursor;
        await writeTraceFile(
          params.store,
          fresh.attemptId,
          mergedTrace.nextTrace,
          nowMs
        );
      }

      if (!adv.mutated) {
        fresh.revision += 1;
        fresh.updatedAtMs = nowMs;
        fresh.lastActiveAtMs = nowMs;
      }

      await tx.multi();
      await tx.set(located.key, JSON.stringify(fresh), {
        expiration: retentionExpiryDate(nowMs),
      });

      const view = toAttemptView(fresh, attemptManifest, nowMs);
      return {
        result: {
          ok: true,
          revision: fresh.revision,
          serverNowMs: nowMs,
          eventCursor: view.eventCursor,
          attempt: view,
        },
      };
    }
  );
}

/**
 * Records explicit pause/resume intent cleanly under revision control.
 */
export async function pauseOrResumeDailyAttempt(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
  readonly attemptId: string;
  readonly revision: number;
  readonly paused: boolean;
  readonly pausedReason: DailyPausedReason;
}): Promise<DailyCheckpointResponse> {
  if (!params.caller.userId) {
    throw new DailyServiceError(
      401,
      'AUTH_REQUIRED',
      'Authentication required.'
    );
  }
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );
  const manifestRec = await ensureDailyManifest(
    params.store,
    context.targetUtcDate,
    params.settings,
    nowMs
  );
  const located = await findAttemptByIdOrThrow({
    store: params.store,
    challengeId: context.targetChallengeId,
    userId: params.caller.userId,
    attemptId: params.attemptId,
    manifest: manifestRec.manifest,
    nowMs,
  });

  if (
    located.record.mode === 'dev-replay' &&
    !isDeveloperTesterIdentity(params.caller, params.settings)
  )
    throw new DailyServiceError(
      403,
      'DEV_REPLAY_FORBIDDEN',
      'Developer replay mode is disabled.'
    );
  const attemptManifest = located.record.replayManifest ?? manifestRec.manifest;

  return runWatchedTransaction<DailyCheckpointResponse>(
    params.store,
    [located.key],
    async (tx) => {
      const fresh = safeJsonParse(
        await params.store.get(located.key),
        isStoredAttemptRecord
      );
      if (!fresh || fresh.attemptId !== params.attemptId) {
        throw attachLatestView(
          new DailyServiceError(409, 'ATTEMPT_SUPERSEDED', 'Attempt changed.'),
          fresh,
          attemptManifest,
          nowMs
        );
      }
      if (params.revision !== fresh.revision) {
        throw attachLatestView(
          new DailyServiceError(409, 'REVISION_CONFLICT', 'Stale revision.'),
          fresh,
          attemptManifest,
          nowMs
        );
      }

      const adv = await advanceAttemptAuthoritativeClock({
        store: params.store,
        record: fresh,
        manifest: attemptManifest,
        todayUtcDate: context.todayUtcDate,
        nowMs,
      });

      if (fresh.status === 'in_progress') {
        if (fresh.state === 'finalizing_deductions') {
          fresh.paused = false;
          fresh.pausedReason = 'none';
        } else {
          fresh.paused = params.paused;
          fresh.pausedReason = params.paused ? params.pausedReason : 'none';
        }
        if (!adv.mutated) {
          fresh.revision += 1;
          fresh.updatedAtMs = nowMs;
        }
        fresh.lastActiveAtMs = nowMs;
      }

      await tx.multi();
      await tx.set(located.key, JSON.stringify(fresh), {
        expiration: retentionExpiryDate(nowMs),
      });

      const view = toAttemptView(fresh, attemptManifest, nowMs);
      return {
        result: {
          ok: true,
          revision: fresh.revision,
          serverNowMs: nowMs,
          eventCursor: view.eventCursor,
          attempt: view,
          ...(adv.autoLockedReality !== undefined
            ? { autoLockedReality: adv.autoLockedReality }
            : {}),
          ...(fresh.completedSummary !== null
            ? {
                completedSummary: fresh.completedSummary,
                completedRank: adv.rank ?? null,
                completedTotalParticipants: adv.totalParticipants ?? 0,
                personalStats: adv.personalStats ?? null,
                communityStats: adv.communityStats ?? null,
              }
            : {}),
        },
      };
    }
  );
}

/**
 * Locks and evaluates a single reality purely server-side from verified action replay + drafts.
 */
export async function submitDailyReality(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
  readonly request: DailySubmitRealityRequest;
}): Promise<DailySubmitRealityResponse> {
  if (!params.caller.userId) {
    throw new DailyServiceError(
      401,
      'AUTH_REQUIRED',
      'Authentication required.'
    );
  }
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );
  const manifestRec = await ensureDailyManifest(
    params.store,
    context.targetUtcDate,
    params.settings,
    nowMs
  );
  const located = await findAttemptByIdOrThrow({
    store: params.store,
    challengeId: context.targetChallengeId,
    userId: params.caller.userId,
    attemptId: params.request.attemptId,
    manifest: manifestRec.manifest,
    nowMs,
  });

  if (
    located.record.mode === 'dev-replay' &&
    !isDeveloperTesterIdentity(params.caller, params.settings)
  )
    throw new DailyServiceError(
      403,
      'DEV_REPLAY_FORBIDDEN',
      'Developer replay mode is disabled.'
    );
  const attemptManifest = located.record.replayManifest ?? manifestRec.manifest;

  return runWatchedTransaction<DailySubmitRealityResponse>(
    params.store,
    [located.key],
    async (tx) => {
      const fresh = safeJsonParse(
        await params.store.get(located.key),
        isStoredAttemptRecord
      );
      if (!fresh || fresh.attemptId !== params.request.attemptId) {
        throw attachLatestView(
          new DailyServiceError(409, 'ATTEMPT_SUPERSEDED', 'Attempt replaced.'),
          fresh,
          attemptManifest,
          nowMs
        );
      }

      // Idempotent retry if this reality was already locked!
      const existingLocked = fresh.lockedResults.find(
        (r) => r.realityIndex === params.request.realityIndex
      );
      if (existingLocked !== undefined) {
        const rankInfo =
          fresh.mode === 'official' && fresh.status === 'completed'
            ? await lookupCallerRank(
                params.store,
                fresh.challengeId,
                fresh.userId
              )
            : { rank: null, score: null, totalParticipants: 0 };
        const [pStats, cStats] = await Promise.all([
          readPersonalStats(params.store, fresh.userId),
          readCommunityStats(params.store, fresh.challengeId),
        ]);
        return {
          abort: true,
          result: {
            attempt:
              fresh.status === 'in_progress'
                ? toAttemptView(fresh, attemptManifest, nowMs)
                : null,
            lockedResult: existingLocked,
            completed: fresh.status === 'completed',
            completedSummary: fresh.completedSummary,
            completedAttemptMode:
              fresh.status === 'completed' ? fresh.mode : null,
            completedRank: rankInfo.rank,
            completedTotalParticipants: rankInfo.totalParticipants,
            personalStats: pStats,
            communityStats: cStats,
          },
        };
      }

      if (params.request.revision !== fresh.revision) {
        throw attachLatestView(
          new DailyServiceError(409, 'REVISION_CONFLICT', 'Stale revision.'),
          fresh,
          attemptManifest,
          nowMs
        );
      }

      await advanceAttemptAuthoritativeClock({
        store: params.store,
        record: fresh,
        manifest: attemptManifest,
        todayUtcDate: context.todayUtcDate,
        nowMs,
      });

      const alreadyAfterClock = fresh.lockedResults.find(
        (r) => r.realityIndex === params.request.realityIndex
      );
      if (alreadyAfterClock !== undefined) {
        await tx.multi();
        await tx.set(located.key, JSON.stringify(fresh), {
          expiration: retentionExpiryDate(nowMs),
        });
        const rankInfo =
          fresh.mode === 'official' && fresh.status === 'completed'
            ? await lookupCallerRank(
                params.store,
                fresh.challengeId,
                fresh.userId
              )
            : { rank: null, score: null, totalParticipants: 0 };
        const [pStats, cStats] = await Promise.all([
          readPersonalStats(params.store, fresh.userId),
          readCommunityStats(params.store, fresh.challengeId),
        ]);
        return {
          result: {
            attempt:
              fresh.status === 'in_progress'
                ? toAttemptView(fresh, attemptManifest, nowMs)
                : null,
            lockedResult: alreadyAfterClock,
            completed: fresh.status === 'completed',
            completedSummary: fresh.completedSummary,
            completedAttemptMode:
              fresh.status === 'completed' ? fresh.mode : null,
            completedRank: rankInfo.rank,
            completedTotalParticipants: rankInfo.totalParticipants,
            personalStats: pStats,
            communityStats: cStats,
          },
        };
      }

      if (fresh.status === 'expired') {
        throw new DailyServiceError(
          410,
          'DAILY_EXPIRED',
          'Midnight UTC passed and this Daily Mystery expired.'
        );
      }
      if (fresh.currentRealityIndex !== params.request.realityIndex) {
        throw attachLatestView(
          new DailyServiceError(
            409,
            'REALITY_MISMATCH',
            'Reality index does not match active investigation.'
          ),
          fresh,
          attemptManifest,
          nowMs
        );
      }

      const trace = await readTraceFile(params.store, fresh.attemptId);
      const mergedTrace = mergeEventsForReality(
        trace,
        params.request.realityIndex,
        params.request.deltaEvents,
        fresh.eventCursorsByReality[params.request.realityIndex],
        params.request.normalClockAtBegin,
        params.request.objects ?? fresh.objects
      );
      await writeTraceFile(
        params.store,
        fresh.attemptId,
        mergedTrace.nextTrace,
        nowMs
      );

      fresh.draftsByReality = fresh.draftsByReality.map(([idx, list]) =>
        idx === params.request.realityIndex
          ? [idx, [...params.request.drafts]]
          : [idx, list]
      );
      fresh.stableByReality = fresh.stableByReality.map(([idx, val]) =>
        idx === params.request.realityIndex
          ? [idx, params.request.declaredStable]
          : [idx, val]
      );

      const realityDuration =
        attemptManifest.realities[params.request.realityIndex]
          ?.durationSeconds ?? 120;
      const durationUsedSeconds = Math.min(
        realityDuration,
        Math.max(
          fresh.realityElapsedSeconds,
          params.request.realityElapsedSeconds
        )
      );
      fresh.totalInvestigationSeconds = Math.max(
        fresh.totalInvestigationSeconds,
        fresh.lockedResults.reduce((acc, r) => acc + r.durationUsedSeconds, 0) +
          durationUsedSeconds
      );

      const lockOutcome = await lockCurrentRealityServerSide({
        store: params.store,
        record: fresh,
        manifest: attemptManifest,
        realityIndex: params.request.realityIndex,
        timedOut: params.request.timedOut,
        durationUsedSeconds,
        declaredStable: params.request.declaredStable,
        drafts: params.request.drafts,
        trace: mergedTrace.nextTrace,
        nowMs,
      });
      fresh.revision += 1;

      await tx.multi();
      await tx.set(located.key, JSON.stringify(fresh), {
        expiration: retentionExpiryDate(nowMs),
      });

      return {
        result: {
          attempt:
            fresh.status === 'in_progress'
              ? toAttemptView(fresh, attemptManifest, nowMs)
              : null,
          lockedResult: lockOutcome.lockedResult,
          completed: lockOutcome.completedNow,
          completedSummary: fresh.completedSummary,
          completedAttemptMode: lockOutcome.completedNow ? fresh.mode : null,
          completedRank: lockOutcome.rank,
          completedTotalParticipants: lockOutcome.totalParticipants,
          personalStats: lockOutcome.personalStats,
          communityStats: lockOutcome.communityStats,
        },
      };
    }
  );
}

/**
 * Abandons the current active attempt cleanly.
 */
export async function abandonDailyAttempt(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
  readonly attemptId: string;
}): Promise<DailyAbandonResponse> {
  if (!params.caller.userId) {
    throw new DailyServiceError(
      401,
      'AUTH_REQUIRED',
      'Authentication required.'
    );
  }
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );
  const manifestRec = await ensureDailyManifest(
    params.store,
    context.targetUtcDate,
    params.settings,
    nowMs
  );
  const located = await findAttemptByIdOrThrow({
    store: params.store,
    challengeId: context.targetChallengeId,
    userId: params.caller.userId,
    attemptId: params.attemptId,
    manifest: manifestRec.manifest,
    nowMs,
  });

  if (
    located.record.mode === 'dev-replay' &&
    !isDeveloperTesterIdentity(params.caller, params.settings)
  )
    throw new DailyServiceError(
      403,
      'DEV_REPLAY_FORBIDDEN',
      'Developer replay mode is disabled.'
    );
  const attemptManifest = located.record.replayManifest ?? manifestRec.manifest;

  return runWatchedTransaction<DailyAbandonResponse>(
    params.store,
    [located.key],
    async (tx) => {
      const fresh = safeJsonParse(
        await params.store.get(located.key),
        isStoredAttemptRecord
      );
      if (!fresh) {
        return { abort: true, result: { abandoned: false, summary: null } };
      }
      if (fresh.status === 'completed') {
        return {
          abort: true,
          result: { abandoned: false, summary: fresh.completedSummary },
        };
      }

      const summary = aggregateSessionEvaluation({
        sessionId: attemptManifest.id,
        sessionLabel: attemptManifest.label,
        mode: attemptManifest.mode,
        status: 'abandoned',
        totalRealities: attemptManifest.realities.length,
        totalInvestigationSeconds: fresh.totalInvestigationSeconds,
        realityResults: fresh.lockedResults,
      });
      fresh.status = 'abandoned';
      fresh.completedSummary = summary;
      fresh.paused = false;
      fresh.pausedReason = 'none';
      fresh.revision += 1;
      fresh.updatedAtMs = nowMs;

      await tx.multi();
      await tx.set(located.key, JSON.stringify(fresh), {
        expiration: retentionExpiryDate(nowMs),
      });

      return {
        result: {
          abandoned: true,
          summary,
        },
      };
    }
  );
}

/**
 * Deletes stored official/dev attempts, traces, board entries, share flags, and user stats for privacy/reset.
 */
export async function deleteUserDailyData(params: {
  readonly store: RedisStoreAdapter;
  readonly userId: string;
  readonly challengeIds: readonly string[];
  readonly deletePersonalStats?: boolean;
}): Promise<void> {
  const keysToDelete: string[] = [];
  for (const cid of params.challengeIds) {
    const { official, dev } = await loadBestAttempts(
      params.store,
      cid,
      params.userId
    );
    if (official) keysToDelete.push(attemptTraceKey(official.attemptId));
    if (dev) keysToDelete.push(attemptTraceKey(dev.attemptId));
    keysToDelete.push(
      officialAttemptKey(cid, params.userId),
      devAttemptKey(cid, params.userId),
      officialFinalizedGuardKey(cid, params.userId),
      `daily:shared:v1:${cid}:${params.userId}`
    );
    if (params.store.zRem) {
      await params.store.zRem(leaderboardKey(cid), [params.userId]);
    }
  }
  if (params.deletePersonalStats) {
    keysToDelete.push(userStatsKey(params.userId));
  }
  if (keysToDelete.length > 0) {
    await params.store.del(...keysToDelete);
  }
}

/**
 * Resets only the trusted owner's isolated replay; official records remain immutable.
 */
export async function resetDeveloperTestAttempt(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
}): Promise<void> {
  if (!params.caller.userId) {
    throw new DailyServiceError(
      401,
      'AUTH_REQUIRED',
      'Authentication required.'
    );
  }
  if (!isDeveloperTesterIdentity(params.caller, params.settings)) {
    throw new DailyServiceError(
      403,
      'DEVELOPER_ONLY',
      'Developer replay is unavailable.'
    );
  }
  const nowMs = params.settings.nowProvider?.() ?? Date.now();
  const todayId = dailyChallengeIdFromUtcDate(utcDateString(new Date(nowMs)));
  // Never reset official progress, rankings, streaks or completion guards.
  await params.store.del(devAttemptKey(todayId, params.caller.userId));
}

/**
 * Reads caller's completed official record for scorecard sharing/results lookup.
 */
export async function getOfficialCompletedAttempt(params: {
  readonly store: RedisStoreAdapter;
  readonly challengeId: string;
  readonly userId: string;
}): Promise<StoredAttemptRecord | null> {
  const rec = safeJsonParse(
    await params.store.get(
      officialAttemptKey(params.challengeId, params.userId)
    ),
    isStoredAttemptRecord
  );
  if (!rec || rec.status !== 'completed' || !rec.completedSummary) {
    return null;
  }
  return rec;
}
