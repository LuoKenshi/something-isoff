import {
  DAILY_FINALIZING_DURATION_SECONDS,
  DAILY_REALITY_COUNT,
  DAILY_REALITY_DURATION_SECONDS,
} from './challenge.ts';
import { DAILY_RULES } from './daily.ts';
import type { AnomalyEngine } from './game/anomalyEngine.ts';
import type { FacingDirection } from './game/movement.ts';
import type { RuntimeObjectState } from './game/objectState.ts';
import type { Point2D } from './game/roomTypes.ts';
import type {
  DraftDeduction,
  RealityEvaluationResult,
  SessionEvaluationSummary,
  SessionManifest,
} from './game/sessionTypes.ts';

export const DEFAULT_DAILY_EPOCH_UTC = '2026-12-01';
export const DAILY_RETENTION_SECONDS = 90 * 24 * 60 * 60;
export const MAX_ACTION_EVENTS_PER_REALITY = 1500;
export const MAX_CHECKPOINT_DELTA_EVENTS = 250;

export type DailyMode = 'official' | 'dev-replay';
export type DailyLifecycleStatus =
  'idle' | 'in_progress' | 'completed' | 'abandoned' | 'expired';
export type DailyPausedReason = 'none' | 'menu' | 'report' | 'offline';
export type DailyAttemptSessionState =
  | 'orientation'
  | 'investigating'
  | 'finalizing_deductions'
  | 'reality_transition';

export type RealityActionEvent =
  | {
      readonly kind: 'step';
      readonly t: number;
      readonly x: number;
      readonly y: number;
      readonly facing: FacingDirection;
      readonly moving: boolean;
      readonly inspectId: string | null;
      readonly deskNotebookOpen?: boolean;
    }
  | {
      readonly kind: 'inspect';
      readonly t: number;
      readonly objectId: string;
      readonly x?: number;
      readonly y?: number;
    }
  | {
      readonly kind: 'action';
      readonly t: number;
      readonly objectId: string;
      readonly actionId: string;
      readonly nextIsOn: boolean;
      readonly nextIsOpen: boolean;
    };

export type StoredRealityTrace = {
  readonly normalClockAtBegin: number;
  readonly initialObjects: readonly [string, RuntimeObjectState][];
  readonly events: readonly RealityActionEvent[];
};

export type EngineCheckpointData = ReturnType<AnomalyEngine['checkpoint']>;

export type ClientSessionCheckpointPayload = {
  readonly attemptId: string;
  readonly revision: number;
  readonly state: DailyAttemptSessionState;
  readonly currentRealityIndex: number;
  readonly realityElapsedSeconds: number;
  readonly realityRemainingSeconds: number | null;
  readonly finalizingRemainingSeconds: number;
  readonly transitionRemainingSeconds: number;
  readonly totalInvestigationSeconds: number;
  readonly paused: boolean;
  readonly pausedReason: DailyPausedReason;
  readonly ground: Point2D;
  readonly facing: FacingDirection;
  readonly objects: readonly [string, RuntimeObjectState][];
  readonly draftsByReality: readonly [number, readonly DraftDeduction[]][];
  readonly stableByReality: readonly [number, boolean][];
  readonly engine: EngineCheckpointData;
  readonly deltaEvents: readonly RealityActionEvent[];
  readonly eventCursor: number;
  readonly normalClockAtBegin?: number;
};

export type DailyAttemptStateView = {
  readonly attemptId: string;
  readonly challengeId: string;
  readonly displayNumber: number;
  readonly utcDate: string;
  readonly mode: DailyMode;
  readonly status: Exclude<DailyLifecycleStatus, 'idle'>;
  readonly revision: number;
  readonly manifest: SessionManifest;
  readonly state: DailyAttemptSessionState;
  readonly currentRealityIndex: number;
  readonly realityElapsedSeconds: number;
  readonly realityRemainingSeconds: number | null;
  readonly finalizingRemainingSeconds: number;
  readonly transitionRemainingSeconds: number;
  readonly totalInvestigationSeconds: number;
  readonly paused: boolean;
  readonly pausedReason: DailyPausedReason;
  readonly ground: Point2D;
  readonly facing: FacingDirection;
  readonly objects: readonly [string, RuntimeObjectState][];
  readonly draftsByReality: readonly [number, readonly DraftDeduction[]][];
  readonly stableByReality: readonly [number, boolean][];
  readonly lockedResults: readonly RealityEvaluationResult[];
  readonly engine: EngineCheckpointData;
  readonly eventCursor: number;
  readonly normalClockAtBegin: number;
  readonly serverNowMs: number;
};

export type DailyPersonalStats = {
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly personalBestScore: number | null;
  readonly personalBestAccuracy: number | null;
  readonly totalCompleted: number;
  readonly lastCompletedUtcDate: string | null;
};

export type DailyCommunityStats = {
  readonly completions: number;
  readonly averageScore: number | null;
  readonly perfectScores: number;
  readonly accuracyAveragePercent: number | null;
};

export type DailyLeaderboardEntry = {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly score: number;
  readonly accuracyPercent: number | null;
  readonly correctDiscoveries: number;
  readonly isCurrentUser: boolean;
};

export type DailyLeaderboardResponse = {
  readonly challengeId: string;
  readonly displayNumber: number;
  readonly utcDate: string;
  readonly entries: readonly DailyLeaderboardEntry[];
  readonly totalParticipants: number;
  readonly callerEntry: DailyLeaderboardEntry | null;
  readonly personalStats: DailyPersonalStats | null;
};

export type DailySharePreviewResponse = {
  readonly officialPostUrl?: string;
  readonly challengeId: string;
  readonly displayNumber: number;
  readonly scoreText: string;
  readonly alreadyShared: boolean;
  readonly pinnedCommentExists: boolean;
  readonly shareBlockedReason: string | null;
};

export type DailyShareResponse = {
  readonly shared: boolean;
  readonly alreadyShared: boolean;
  readonly scoreText: string;
  readonly commentId?: string;
  readonly commentPermalink?: string;
  readonly fallbackReason?: string;
};

export type DailyStatusResponse = {
  readonly todayChallengeId: string;
  readonly todayDisplayNumber: number;
  readonly todayUtcDate: string;
  readonly targetChallengeId: string;
  readonly targetDisplayNumber: number;
  readonly targetUtcDate: string;
  readonly isPostExpired: boolean;
  readonly isAuthenticated: boolean;
  readonly username: string | null;
  readonly isDeveloperTester: boolean;
  readonly lockoutEnforced: boolean;
  readonly hasActiveAttempt: boolean;
  readonly activeAttempt: DailyAttemptStateView | null;
  readonly completedSummary: SessionEvaluationSummary | null;
  readonly completedAttemptMode: DailyMode | null;
  readonly completedRank: number | null;
  readonly completedTotalParticipants: number;
  readonly personalStats: DailyPersonalStats | null;
  readonly communityStats: DailyCommunityStats | null;
  readonly canPlayOfficial: boolean;
  readonly canPlayDevReplay: boolean;
  readonly nextMysteryMessage: string | null;
};

export type DailyStartResponse = {
  readonly created: boolean;
  readonly attempt: DailyAttemptStateView;
  readonly message?: string;
};

export type DailyCheckpointResponse = {
  readonly ok: boolean;
  readonly revision: number;
  readonly serverNowMs: number;
  readonly eventCursor: number;
  readonly attempt: DailyAttemptStateView;
  readonly autoLockedReality?: RealityEvaluationResult;
  readonly completedSummary?: SessionEvaluationSummary;
  readonly completedRank?: number | null;
  readonly completedTotalParticipants?: number;
  readonly personalStats?: DailyPersonalStats | null;
  readonly communityStats?: DailyCommunityStats | null;
};

export type DailySubmitRealityRequest = {
  readonly attemptId: string;
  readonly revision: number;
  readonly realityIndex: number;
  readonly timedOut: boolean;
  readonly realityElapsedSeconds: number;
  readonly declaredStable: boolean;
  readonly drafts: readonly DraftDeduction[];
  readonly deltaEvents: readonly RealityActionEvent[];
  readonly objects?: readonly [string, RuntimeObjectState][];
  readonly normalClockAtBegin?: number;
};

export type DailySubmitRealityResponse = {
  readonly attempt: DailyAttemptStateView | null;
  readonly lockedResult: RealityEvaluationResult;
  readonly completed: boolean;
  readonly completedSummary: SessionEvaluationSummary | null;
  readonly completedAttemptMode: DailyMode | null;
  readonly completedRank: number | null;
  readonly completedTotalParticipants: number;
  readonly personalStats: DailyPersonalStats | null;
  readonly communityStats: DailyCommunityStats | null;
};

export type DailyAbandonResponse = {
  readonly abandoned: boolean;
  readonly summary: SessionEvaluationSummary | null;
};

const UTC_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const CHALLENGE_ID_REGEX = /^daily-v1-(\d{4}-\d{2}-\d{2})$/;
const FACING_DIRECTIONS: readonly FacingDirection[] = [
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
  'nw',
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFacingDirection(value: unknown): value is FacingDirection {
  return (
    typeof value === 'string' && FACING_DIRECTIONS.some((dir) => dir === value)
  );
}

export function isUtcDateString(value: unknown): value is string {
  return typeof value === 'string' && parseUtcDateMs(value) !== null;
}

export function parseUtcDateMs(utcDate: string): number | null {
  const match = UTC_DATE_REGEX.exec(utcDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function utcDateString(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function normalizeDailyEpoch(raw?: string): string {
  if (typeof raw === 'string' && parseUtcDateMs(raw.trim()) !== null) {
    return raw.trim();
  }
  return DEFAULT_DAILY_EPOCH_UTC;
}

export function previousUtcDateString(utcDate: string): string {
  const ms = parseUtcDateMs(utcDate);
  if (ms === null) return utcDate;
  return new Date(ms - 86_400_000).toISOString().slice(0, 10);
}

export function computeDailyDisplayNumber(
  utcDate: string,
  epochUtc: string = DEFAULT_DAILY_EPOCH_UTC
): number {
  const dayMs = parseUtcDateMs(utcDate);
  const epochMs = parseUtcDateMs(normalizeDailyEpoch(epochUtc));
  if (dayMs === null || epochMs === null) return 1;
  const diffDays = Math.floor((dayMs - epochMs) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function dailyChallengeIdFromUtcDate(utcDate: string): string {
  return `${DAILY_RULES}-${utcDate}`;
}

export function utcDateFromChallengeId(challengeId: string): string | null {
  const match = CHALLENGE_ID_REGEX.exec(challengeId.trim());
  if (!match || !match[1]) return null;
  return parseUtcDateMs(match[1]) !== null ? match[1] : null;
}

export function isDailyChallengeId(value: unknown): value is string {
  return typeof value === 'string' && utcDateFromChallengeId(value) !== null;
}

export function formatDailyPostTitle(displayNumber: number): string {
  const safe = Math.max(1, Math.floor(displayNumber));
  return `Something isoff — Daily Mystery #${String(safe).padStart(3, '0')}`;
}

export function isDailyAttemptSessionState(
  value: unknown
): value is DailyAttemptSessionState {
  return (
    value === 'orientation' ||
    value === 'investigating' ||
    value === 'finalizing_deductions' ||
    value === 'reality_transition'
  );
}

export function isDailyPausedReason(
  value: unknown
): value is DailyPausedReason {
  return (
    value === 'none' ||
    value === 'menu' ||
    value === 'report' ||
    value === 'offline'
  );
}

export function isRealityActionEvent(
  value: unknown
): value is RealityActionEvent {
  if (!isRecord(value)) return false;
  if (typeof value['t'] !== 'number' || !Number.isFinite(value['t'])) {
    return false;
  }
  const kind = value['kind'];
  if (kind === 'step') {
    return (
      typeof value['x'] === 'number' &&
      Number.isFinite(value['x']) &&
      typeof value['y'] === 'number' &&
      Number.isFinite(value['y']) &&
      isFacingDirection(value['facing']) &&
      typeof value['moving'] === 'boolean' &&
      (value['inspectId'] === null || typeof value['inspectId'] === 'string') &&
      (value['deskNotebookOpen'] === undefined ||
        typeof value['deskNotebookOpen'] === 'boolean')
    );
  }
  if (kind === 'inspect') {
    return (
      typeof value['objectId'] === 'string' &&
      value['objectId'].length > 0 &&
      (value['x'] === undefined ||
        (typeof value['x'] === 'number' && Number.isFinite(value['x']))) &&
      (value['y'] === undefined ||
        (typeof value['y'] === 'number' && Number.isFinite(value['y'])))
    );
  }
  if (kind === 'action') {
    return (
      typeof value['objectId'] === 'string' &&
      value['objectId'].length > 0 &&
      typeof value['actionId'] === 'string' &&
      value['actionId'].length > 0 &&
      typeof value['nextIsOn'] === 'boolean' &&
      typeof value['nextIsOpen'] === 'boolean'
    );
  }
  return false;
}

function isPoint2DValue(value: unknown): value is Point2D {
  return (
    isRecord(value) &&
    typeof value['x'] === 'number' &&
    Number.isFinite(value['x']) &&
    typeof value['y'] === 'number' &&
    Number.isFinite(value['y'])
  );
}

function isRuntimeObjectStateValue(
  value: unknown
): value is RuntimeObjectState {
  if (!isRecord(value)) return false;
  return (
    typeof value['isOn'] === 'boolean' &&
    typeof value['isOpen'] === 'boolean' &&
    typeof value['channel'] === 'string' &&
    typeof value['pillowLifted'] === 'boolean' &&
    typeof value['curtainsOpen'] === 'boolean' &&
    typeof value['deskFocus'] === 'string' &&
    typeof value['variant'] === 'string' &&
    typeof value['interactionCount'] === 'number' &&
    Number.isFinite(value['interactionCount'])
  );
}

export function isObjectsEntryArray(
  value: unknown
): value is [string, RuntimeObjectState][] {
  return (
    Array.isArray(value) &&
    value.every(
      (row) =>
        Array.isArray(row) &&
        row.length >= 2 &&
        typeof row[0] === 'string' &&
        isRuntimeObjectStateValue(row[1])
    )
  );
}

export function isDraftDeductionValue(value: unknown): value is DraftDeduction {
  if (!isRecord(value)) return false;
  return (
    typeof value['id'] === 'string' &&
    typeof value['objectId'] === 'string' &&
    typeof value['reportText'] === 'string' &&
    typeof value['deductionId'] === 'string' &&
    typeof value['createdAtSeconds'] === 'number' &&
    typeof value['updatedAtSeconds'] === 'number' &&
    (value['additionalObjectIds'] === undefined ||
      (Array.isArray(value['additionalObjectIds']) &&
        value['additionalObjectIds'].every(
          (item) => typeof item === 'string'
        ))) &&
    (value['linkedObjectId'] === undefined ||
      typeof value['linkedObjectId'] === 'string')
  );
}

function isDraftsByRealityValue(
  value: unknown
): value is [number, DraftDeduction[]][] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        Array.isArray(entry) &&
        entry.length >= 2 &&
        typeof entry[0] === 'number' &&
        Number.isInteger(entry[0]) &&
        entry[0] >= 0 &&
        entry[0] < DAILY_REALITY_COUNT &&
        Array.isArray(entry[1]) &&
        entry[1].every(isDraftDeductionValue)
    )
  );
}

function isStableByRealityValue(value: unknown): value is [number, boolean][] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        Array.isArray(entry) &&
        entry.length >= 2 &&
        typeof entry[0] === 'number' &&
        Number.isInteger(entry[0]) &&
        entry[0] >= 0 &&
        entry[0] < DAILY_REALITY_COUNT &&
        typeof entry[1] === 'boolean'
    )
  );
}

function isEngineCheckpointValue(
  value: unknown
): value is EngineCheckpointData {
  if (!isRecord(value)) return false;
  return (
    typeof value['elapsedSeconds'] === 'number' &&
    Number.isFinite(value['elapsedSeconds']) &&
    typeof value['effectiveClockSeconds'] === 'number' &&
    Number.isFinite(value['effectiveClockSeconds']) &&
    Array.isArray(value['readyReverts']) &&
    Array.isArray(value['instances'])
  );
}

export function parseStartDailyRequest(
  value: unknown
): { readonly mode?: DailyMode } | null {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) return null;
  const rawMode = value['mode'];
  if (rawMode === undefined) return {};
  if (rawMode === 'official' || rawMode === 'dev-replay') {
    return { mode: rawMode };
  }
  return null;
}

export function parseCheckpointPayload(
  value: unknown
): ClientSessionCheckpointPayload | null {
  if (!isRecord(value)) return null;
  const attemptId = value['attemptId'];
  const revision = value['revision'];
  const state = value['state'];
  const currentRealityIndex = value['currentRealityIndex'];
  const realityElapsedSeconds = value['realityElapsedSeconds'];
  const realityRemainingSeconds = value['realityRemainingSeconds'];
  const finalizingRemainingSeconds = value['finalizingRemainingSeconds'];
  const transitionRemainingSeconds = value['transitionRemainingSeconds'];
  const totalInvestigationSeconds = value['totalInvestigationSeconds'];
  const paused = value['paused'];
  const pausedReason = value['pausedReason'];
  const ground = value['ground'];
  const facing = value['facing'];
  const objects = value['objects'];
  const draftsByReality = value['draftsByReality'];
  const stableByReality = value['stableByReality'];
  const engine = value['engine'];
  const deltaEvents = value['deltaEvents'];
  const eventCursor = value['eventCursor'];
  const normalClockAtBegin = value['normalClockAtBegin'];

  if (
    typeof attemptId !== 'string' ||
    attemptId.length === 0 ||
    typeof revision !== 'number' ||
    !Number.isInteger(revision) ||
    revision < 0 ||
    !isDailyAttemptSessionState(state) ||
    typeof currentRealityIndex !== 'number' ||
    !Number.isInteger(currentRealityIndex) ||
    currentRealityIndex < 0 ||
    currentRealityIndex >= DAILY_REALITY_COUNT ||
    typeof realityElapsedSeconds !== 'number' ||
    !Number.isFinite(realityElapsedSeconds) ||
    realityElapsedSeconds < 0 ||
    realityElapsedSeconds > DAILY_REALITY_DURATION_SECONDS + 10 ||
    (realityRemainingSeconds !== null &&
      (typeof realityRemainingSeconds !== 'number' ||
        !Number.isFinite(realityRemainingSeconds))) ||
    typeof finalizingRemainingSeconds !== 'number' ||
    !Number.isFinite(finalizingRemainingSeconds) ||
    finalizingRemainingSeconds < 0 ||
    finalizingRemainingSeconds > DAILY_FINALIZING_DURATION_SECONDS + 5 ||
    typeof transitionRemainingSeconds !== 'number' ||
    !Number.isFinite(transitionRemainingSeconds) ||
    typeof totalInvestigationSeconds !== 'number' ||
    !Number.isFinite(totalInvestigationSeconds) ||
    typeof paused !== 'boolean' ||
    !isDailyPausedReason(pausedReason) ||
    !isPoint2DValue(ground) ||
    !isFacingDirection(facing) ||
    !isObjectsEntryArray(objects) ||
    !isDraftsByRealityValue(draftsByReality) ||
    !isStableByRealityValue(stableByReality) ||
    !isEngineCheckpointValue(engine) ||
    !Array.isArray(deltaEvents) ||
    deltaEvents.length > MAX_CHECKPOINT_DELTA_EVENTS ||
    !deltaEvents.every(isRealityActionEvent) ||
    typeof eventCursor !== 'number' ||
    !Number.isInteger(eventCursor) ||
    eventCursor < 0 ||
    (normalClockAtBegin !== undefined &&
      (typeof normalClockAtBegin !== 'number' ||
        !Number.isFinite(normalClockAtBegin)))
  ) {
    return null;
  }

  return {
    attemptId,
    revision,
    state,
    currentRealityIndex,
    realityElapsedSeconds,
    realityRemainingSeconds,
    finalizingRemainingSeconds,
    transitionRemainingSeconds,
    totalInvestigationSeconds,
    paused,
    pausedReason,
    ground,
    facing,
    objects,
    draftsByReality,
    stableByReality,
    engine,
    deltaEvents,
    eventCursor,
    ...(normalClockAtBegin !== undefined ? { normalClockAtBegin } : {}),
  };
}

export function parsePauseDailyRequest(value: unknown): {
  readonly attemptId: string;
  readonly revision: number;
  readonly paused: boolean;
  readonly pausedReason: DailyPausedReason;
} | null {
  if (!isRecord(value)) return null;
  if (
    typeof value['attemptId'] !== 'string' ||
    value['attemptId'].length === 0 ||
    typeof value['revision'] !== 'number' ||
    !Number.isInteger(value['revision']) ||
    value['revision'] < 0 ||
    typeof value['paused'] !== 'boolean' ||
    !isDailyPausedReason(value['pausedReason'])
  ) {
    return null;
  }
  return {
    attemptId: value['attemptId'],
    revision: value['revision'],
    paused: value['paused'],
    pausedReason: value['pausedReason'],
  };
}

export function parseSubmitRealityRequest(
  value: unknown
): DailySubmitRealityRequest | null {
  if (!isRecord(value)) return null;
  const attemptId = value['attemptId'];
  const revision = value['revision'];
  const realityIndex = value['realityIndex'];
  const timedOut = value['timedOut'];
  const realityElapsedSeconds = value['realityElapsedSeconds'];
  const declaredStable = value['declaredStable'];
  const drafts = value['drafts'];
  const deltaEvents = value['deltaEvents'];
  const objects = value['objects'];
  const normalClockAtBegin = value['normalClockAtBegin'];

  if (
    typeof attemptId !== 'string' ||
    attemptId.length === 0 ||
    typeof revision !== 'number' ||
    !Number.isInteger(revision) ||
    revision < 0 ||
    typeof realityIndex !== 'number' ||
    !Number.isInteger(realityIndex) ||
    realityIndex < 0 ||
    realityIndex >= DAILY_REALITY_COUNT ||
    typeof timedOut !== 'boolean' ||
    typeof realityElapsedSeconds !== 'number' ||
    !Number.isFinite(realityElapsedSeconds) ||
    realityElapsedSeconds < 0 ||
    typeof declaredStable !== 'boolean' ||
    !Array.isArray(drafts) ||
    !drafts.every(isDraftDeductionValue) ||
    !Array.isArray(deltaEvents) ||
    deltaEvents.length > MAX_ACTION_EVENTS_PER_REALITY ||
    !deltaEvents.every(isRealityActionEvent) ||
    (objects !== undefined && !isObjectsEntryArray(objects)) ||
    (normalClockAtBegin !== undefined &&
      (typeof normalClockAtBegin !== 'number' ||
        !Number.isFinite(normalClockAtBegin)))
  ) {
    return null;
  }

  return {
    attemptId,
    revision,
    realityIndex,
    timedOut,
    realityElapsedSeconds,
    declaredStable,
    drafts,
    deltaEvents,
    ...(objects !== undefined ? { objects } : {}),
    ...(normalClockAtBegin !== undefined ? { normalClockAtBegin } : {}),
  };
}

export function isDailyPersonalStats(
  value: unknown
): value is DailyPersonalStats {
  if (!isRecord(value)) return false;
  return (
    typeof value['currentStreak'] === 'number' &&
    typeof value['bestStreak'] === 'number' &&
    (value['personalBestScore'] === null ||
      typeof value['personalBestScore'] === 'number') &&
    (value['personalBestAccuracy'] === null ||
      typeof value['personalBestAccuracy'] === 'number') &&
    typeof value['totalCompleted'] === 'number' &&
    (value['lastCompletedUtcDate'] === null ||
      typeof value['lastCompletedUtcDate'] === 'string')
  );
}

export function isDailyCommunityStats(
  value: unknown
): value is DailyCommunityStats {
  if (!isRecord(value)) return false;
  return (
    typeof value['completions'] === 'number' &&
    (value['averageScore'] === null ||
      typeof value['averageScore'] === 'number') &&
    typeof value['perfectScores'] === 'number' &&
    (value['accuracyAveragePercent'] === null ||
      typeof value['accuracyAveragePercent'] === 'number')
  );
}

export function isDailyLeaderboardResponse(
  value: unknown
): value is DailyLeaderboardResponse {
  if (!isRecord(value)) return false;
  return (
    isDailyChallengeId(value['challengeId']) &&
    typeof value['displayNumber'] === 'number' &&
    typeof value['utcDate'] === 'string' &&
    Array.isArray(value['entries']) &&
    typeof value['totalParticipants'] === 'number'
  );
}

export function isDailyStatusResponse(
  value: unknown
): value is DailyStatusResponse {
  if (!isRecord(value)) return false;
  return (
    isDailyChallengeId(value['todayChallengeId']) &&
    isDailyChallengeId(value['targetChallengeId']) &&
    typeof value['isPostExpired'] === 'boolean' &&
    typeof value['isAuthenticated'] === 'boolean' &&
    typeof value['hasActiveAttempt'] === 'boolean' &&
    typeof value['canPlayOfficial'] === 'boolean' &&
    typeof value['canPlayDevReplay'] === 'boolean'
  );
}

export function isDailySharePreviewResponse(
  value: unknown
): value is DailySharePreviewResponse {
  if (!isRecord(value)) return false;
  return (
    isDailyChallengeId(value['challengeId']) &&
    typeof value['displayNumber'] === 'number' &&
    typeof value['scoreText'] === 'string' &&
    typeof value['alreadyShared'] === 'boolean' &&
    typeof value['pinnedCommentExists'] === 'boolean'
  );
}

export function isDailyShareResponse(
  value: unknown
): value is DailyShareResponse {
  if (!isRecord(value)) return false;
  return (
    typeof value['shared'] === 'boolean' &&
    typeof value['alreadyShared'] === 'boolean' &&
    typeof value['scoreText'] === 'string'
  );
}
