import {
  isDailyAttemptSessionState,
  isDailyChallengeId,
  isDailyCommunityStats,
  isDailyLeaderboardResponse,
  isDailyPersonalStats,
  isDailySharePreviewResponse,
  isDailyShareResponse,
  isDailyStatusResponse,
  isRecord,
  type ClientSessionCheckpointPayload,
  type DailyAbandonResponse,
  type DailyAttemptStateView,
  type DailyCheckpointResponse,
  type DailyCommunityStats,
  type DailyLeaderboardResponse,
  type DailyMode,
  type DailyPausedReason,
  type DailyPersonalStats,
  type DailySharePreviewResponse,
  type DailyShareResponse,
  type DailyStartResponse,
  type DailyStatusResponse,
  type DailySubmitRealityRequest,
  type DailySubmitRealityResponse,
} from '../../shared/dailyContract.ts';
import type { SessionEvaluationSummary } from '../core/sessionTypes.ts';

export class DailyApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly latestAttempt?: DailyAttemptStateView;
  readonly unreachable: boolean;

  constructor(params: {
    readonly status: number;
    readonly code: string;
    readonly message: string;
    readonly latestAttempt?: DailyAttemptStateView;
    readonly unreachable?: boolean;
  }) {
    super(params.message);
    this.name = 'DailyApiError';
    this.status = params.status;
    this.code = params.code;
    this.unreachable = params.unreachable ?? false;
    if (params.latestAttempt !== undefined) {
      this.latestAttempt = params.latestAttempt;
    }
  }
}

export function dailySaveKey(id: string): string {
  const host: unknown = Reflect.get(globalThis, 'devvit');
  const context =
    host && typeof host === 'object' && 'context' in host ? host.context : null;
  const user =
    context &&
    typeof context === 'object' &&
    'userId' in context &&
    typeof context.userId === 'string'
      ? context.userId
      : 'guest';
  return id + ':' + user;
}

export async function currentChallenge(): Promise<string> {
  const response = await fetch('/api/daily', {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Daily challenge unavailable');
  const data: unknown = await response.json();
  if (
    typeof data !== 'object' ||
    !data ||
    !('challenge' in data) ||
    !isDailyChallengeId(data.challenge)
  ) {
    throw new Error('Invalid day');
  }
  return data.challenge;
}

function isAttemptViewLike(value: unknown): value is DailyAttemptStateView {
  return (
    isRecord(value) &&
    typeof value['attemptId'] === 'string' &&
    isDailyChallengeId(value['challengeId']) &&
    typeof value['revision'] === 'number' &&
    isDailyAttemptSessionState(value['state'])
  );
}

async function parseErrorResponse(response: Response): Promise<DailyApiError> {
  const fallbackMsg = `Daily server request failed (${response.status}).`;
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return new DailyApiError({
      status: response.status,
      code: `HTTP_${response.status}`,
      message: fallbackMsg,
      unreachable: response.status === 404 || response.status >= 502,
    });
  }
  if (isRecord(body)) {
    const code =
      typeof body['code'] === 'string'
        ? body['code']
        : `HTTP_${response.status}`;
    const message =
      typeof body['message'] === 'string' ? body['message'] : fallbackMsg;
    const latestAttempt = isAttemptViewLike(body['latestAttempt'])
      ? body['latestAttempt']
      : undefined;
    return new DailyApiError({
      status: response.status,
      code,
      message,
      ...(latestAttempt !== undefined ? { latestAttempt } : {}),
    });
  }
  return new DailyApiError({
    status: response.status,
    code: `HTTP_${response.status}`,
    message: fallbackMsg,
  });
}

async function fetchDailyJson(
  url: string,
  init: RequestInit = {}
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch (err) {
    throw new DailyApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message:
        err instanceof Error ? err.message : 'Unable to reach daily server.',
      unreachable: true,
    });
  }
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  try {
    return await response.json();
  } catch {
    throw new DailyApiError({
      status: response.status,
      code: 'INVALID_JSON',
      message: 'Unexpected response from daily server.',
      unreachable: true,
    });
  }
}

function isSessionSummaryLike(
  value: unknown
): value is SessionEvaluationSummary {
  return (
    isRecord(value) &&
    typeof value['sessionId'] === 'string' &&
    isRecord(value['provisionalMetrics']) &&
    Array.isArray(value['realityResults'])
  );
}

function isLockedResultLike(
  value: unknown
): value is DailySubmitRealityResponse['lockedResult'] {
  return (
    isRecord(value) &&
    typeof value['realityIndex'] === 'number' &&
    Array.isArray(value['lockedDeductions']) &&
    Array.isArray(value['anomalyBreakdown'])
  );
}

function isSubmitRealityResponseLike(
  value: unknown
): value is DailySubmitRealityResponse {
  return (
    isRecord(value) &&
    typeof value['completed'] === 'boolean' &&
    isLockedResultLike(value['lockedResult'])
  );
}

export async function fetchDailyStatus(): Promise<DailyStatusResponse> {
  const data = await fetchDailyJson('/api/daily/status', { method: 'GET' });
  if (!isDailyStatusResponse(data)) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_STATUS',
      message: 'Malformed daily status response.',
    });
  }
  return data;
}

export async function startDailyAttempt(
  mode?: DailyMode
): Promise<DailyStartResponse> {
  const data = await fetchDailyJson('/api/daily/start', {
    method: 'POST',
    body: JSON.stringify(mode !== undefined ? { mode } : {}),
  });
  if (
    !isRecord(data) ||
    typeof data['created'] !== 'boolean' ||
    !isAttemptViewLike(data['attempt'])
  ) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_START',
      message: 'Malformed daily start response.',
    });
  }
  return {
    created: data['created'],
    attempt: data['attempt'],
    ...(typeof data['message'] === 'string'
      ? { message: data['message'] }
      : {}),
  };
}

export async function checkpointDailyAttempt(
  payload: ClientSessionCheckpointPayload,
  keepalive = false
): Promise<DailyCheckpointResponse> {
  const data = await fetchDailyJson('/api/daily/checkpoint', {
    method: 'POST',
    keepalive,
    body: JSON.stringify(payload),
  });
  if (
    !isRecord(data) ||
    typeof data['ok'] !== 'boolean' ||
    typeof data['revision'] !== 'number' ||
    !isAttemptViewLike(data['attempt'])
  ) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_CHECKPOINT_RESPONSE',
      message: 'Malformed checkpoint response.',
    });
  }
  const serverNowMs =
    typeof data['serverNowMs'] === 'number' ? data['serverNowMs'] : Date.now();
  const eventCursor =
    typeof data['eventCursor'] === 'number'
      ? data['eventCursor']
      : data['attempt'].eventCursor;
  return {
    ok: data['ok'],
    revision: data['revision'],
    serverNowMs,
    eventCursor,
    attempt: data['attempt'],
    ...(isSessionSummaryLike(data['completedSummary'])
      ? {
          completedSummary: data['completedSummary'],
        }
      : {}),
  };
}

export async function pauseDailyAttempt(params: {
  readonly attemptId: string;
  readonly revision: number;
  readonly paused: boolean;
  readonly pausedReason: DailyPausedReason;
}): Promise<DailyCheckpointResponse> {
  const data = await fetchDailyJson('/api/daily/pause', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (
    !isRecord(data) ||
    typeof data['ok'] !== 'boolean' ||
    typeof data['revision'] !== 'number' ||
    !isAttemptViewLike(data['attempt'])
  ) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_PAUSE_RESPONSE',
      message: 'Malformed pause response.',
    });
  }
  return {
    ok: data['ok'],
    revision: data['revision'],
    serverNowMs:
      typeof data['serverNowMs'] === 'number'
        ? data['serverNowMs']
        : Date.now(),
    eventCursor:
      typeof data['eventCursor'] === 'number'
        ? data['eventCursor']
        : data['attempt'].eventCursor,
    attempt: data['attempt'],
  };
}

export async function submitDailyReality(
  request: DailySubmitRealityRequest
): Promise<DailySubmitRealityResponse> {
  const data = await fetchDailyJson('/api/daily/submit-reality', {
    method: 'POST',
    body: JSON.stringify(request),
  });
  if (!isSubmitRealityResponseLike(data)) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_SUBMIT_RESPONSE',
      message: 'Malformed submit-reality response.',
    });
  }
  return data;
}

export async function abandonDailyAttempt(
  attemptId: string
): Promise<DailyAbandonResponse> {
  const data = await fetchDailyJson('/api/daily/abandon', {
    method: 'POST',
    body: JSON.stringify({ attemptId }),
  });
  if (!isRecord(data) || typeof data['abandoned'] !== 'boolean') {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_ABANDON_RESPONSE',
      message: 'Malformed abandon response.',
    });
  }
  return {
    abandoned: data['abandoned'],
    summary: isSessionSummaryLike(data['summary']) ? data['summary'] : null,
  };
}

export async function fetchDailyResults(): Promise<{
  readonly challengeId: string;
  readonly displayNumber: number;
  readonly summary: SessionEvaluationSummary | null;
  readonly mode: DailyMode | null;
  readonly rank: number | null;
  readonly totalParticipants: number;
  readonly personalStats: DailyPersonalStats | null;
  readonly communityStats: DailyCommunityStats | null;
}> {
  const data = await fetchDailyJson('/api/daily/results', { method: 'GET' });
  if (!isRecord(data) || !isDailyChallengeId(data['challengeId'])) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_RESULTS',
      message: 'Malformed daily results response.',
    });
  }
  return {
    challengeId: data['challengeId'],
    displayNumber:
      typeof data['displayNumber'] === 'number' ? data['displayNumber'] : 1,
    summary: isSessionSummaryLike(data['summary']) ? data['summary'] : null,
    mode:
      data['mode'] === 'official' || data['mode'] === 'dev-replay'
        ? data['mode']
        : null,
    rank: typeof data['rank'] === 'number' ? data['rank'] : null,
    totalParticipants:
      typeof data['totalParticipants'] === 'number'
        ? data['totalParticipants']
        : 0,
    personalStats: isDailyPersonalStats(data['personalStats'])
      ? data['personalStats']
      : null,
    communityStats: isDailyCommunityStats(data['communityStats'])
      ? data['communityStats']
      : null,
  };
}

export async function fetchDailyLeaderboard(
  challengeId?: string
): Promise<DailyLeaderboardResponse> {
  const query =
    challengeId && isDailyChallengeId(challengeId)
      ? `?challengeId=${encodeURIComponent(challengeId)}`
      : '';
  const data = await fetchDailyJson(`/api/daily/leaderboard${query}`, {
    method: 'GET',
  });
  if (!isDailyLeaderboardResponse(data)) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_LEADERBOARD',
      message: 'Malformed daily leaderboard response.',
    });
  }
  return data;
}

export const readBoard = fetchDailyLeaderboard;

export async function fetchSharePreview(): Promise<DailySharePreviewResponse> {
  const data = await fetchDailyJson('/api/daily/share-preview', {
    method: 'GET',
  });
  if (!isDailySharePreviewResponse(data)) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_SHARE_PREVIEW',
      message: 'Malformed share preview response.',
    });
  }
  return data;
}

export async function postShareScore(): Promise<DailyShareResponse> {
  const data = await fetchDailyJson('/api/daily/share', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!isDailyShareResponse(data)) {
    throw new DailyApiError({
      status: 500,
      code: 'INVALID_SHARE_RESPONSE',
      message: 'Malformed share response.',
    });
  }
  return data;
}

export async function copyScorecardText(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
