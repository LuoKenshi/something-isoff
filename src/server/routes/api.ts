import { Hono, type Context } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DecrementResponse,
  IncrementResponse,
  InitResponse,
} from '../../shared/api.ts';
import {
  isDailyChallengeId,
  isRecord,
  parseCheckpointPayload,
  parsePauseDailyRequest,
  parseStartDailyRequest,
  parseSubmitRealityRequest,
  utcDateFromChallengeId,
} from '../../shared/dailyContract.ts';
import { readDailyLeaderboard } from '../core/dailyRankings.ts';
import {
  getSharePreviewForCaller,
  shareScorecardForCaller,
} from '../core/dailyPosts.ts';
import {
  abandonDailyAttempt,
  checkpointDailyAttempt,
  DailyServiceError,
  getDailyStatus,
  pauseOrResumeDailyAttempt,
  resolveChallengeContext,
  startOrResumeDailyAttempt,
  submitDailyReality,
} from '../core/dailyService.ts';
import {
  createDevvitRedisAdapter,
  loadRuntimeDailySettings,
  resolveRuntimeCallerIdentity,
} from '../core/dailySettings.ts';
import { createLiveRedditPostGateway } from '../core/post.ts';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

async function safeJsonBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

function handleDailyError(c: Context, error: unknown): Response {
  if (error instanceof DailyServiceError) {
    const payload = {
      status: 'error' as const,
      code: error.code,
      message: error.message,
      ...(error.latestAttempt !== undefined
        ? { latestAttempt: error.latestAttempt }
        : {}),
    };
    if (error.statusCode === 401) return c.json(payload, 401);
    if (error.statusCode === 403) return c.json(payload, 403);
    if (error.statusCode === 409) return c.json(payload, 409);
    if (error.statusCode === 410) return c.json(payload, 410);
    return c.json(payload, 400);
  }
  console.error('Unhandled daily route error:', error);
  return c.json(
    {
      status: 'error' as const,
      code: 'INTERNAL_ERROR',
      message: 'Unexpected server error handling daily request.',
    },
    500
  );
}

api.get('/daily', async (c) => {
  try {
    const settings = await loadRuntimeDailySettings();
    const store = createDevvitRedisAdapter();
    const resolved = await resolveChallengeContext(
      store,
      context.postId,
      settings,
      Date.now()
    );
    return c.json({
      challenge: resolved.targetChallengeId,
      todayChallengeId: resolved.todayChallengeId,
      displayNumber: resolved.targetDisplayNumber,
      utcDate: resolved.targetUtcDate,
      isPostExpired: resolved.isPostExpired,
    });
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.get('/daily/status', async (c) => {
  try {
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const status = await getDailyStatus({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
    });
    return c.json(status);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.post('/daily/start', async (c) => {
  try {
    const raw = await safeJsonBody(c);
    const parsed = parseStartDailyRequest(raw);
    if (parsed === null) {
      return c.json(
        {
          status: 'error' as const,
          code: 'INVALID_REQUEST',
          message: 'Invalid daily start request body.',
        },
        400
      );
    }
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const started = await startOrResumeDailyAttempt({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
      ...(parsed.mode !== undefined ? { requestedMode: parsed.mode } : {}),
    });
    return c.json(started);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.post('/daily/checkpoint', async (c) => {
  try {
    const raw = await safeJsonBody(c);
    const payload = parseCheckpointPayload(raw);
    if (payload === null) {
      return c.json(
        {
          status: 'error' as const,
          code: 'INVALID_CHECKPOINT',
          message: 'Invalid checkpoint payload.',
        },
        400
      );
    }
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const response = await checkpointDailyAttempt({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
      payload,
    });
    return c.json(response);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.post('/daily/pause', async (c) => {
  try {
    const raw = await safeJsonBody(c);
    const parsed = parsePauseDailyRequest(raw);
    if (parsed === null) {
      return c.json(
        {
          status: 'error' as const,
          code: 'INVALID_PAUSE_REQUEST',
          message: 'Invalid pause payload.',
        },
        400
      );
    }
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const response = await pauseOrResumeDailyAttempt({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
      attemptId: parsed.attemptId,
      revision: parsed.revision,
      paused: parsed.paused,
      pausedReason: parsed.pausedReason,
    });
    return c.json(response);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.post('/daily/submit-reality', async (c) => {
  try {
    const raw = await safeJsonBody(c);
    const parsed = parseSubmitRealityRequest(raw);
    if (parsed === null) {
      return c.json(
        {
          status: 'error' as const,
          code: 'INVALID_SUBMIT_REQUEST',
          message: 'Invalid submit-reality payload.',
        },
        400
      );
    }
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const response = await submitDailyReality({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
      request: parsed,
    });
    return c.json(response);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.post('/daily/abandon', async (c) => {
  try {
    const raw = await safeJsonBody(c);
    if (
      !isRecord(raw) ||
      typeof raw['attemptId'] !== 'string' ||
      raw['attemptId'].length === 0
    ) {
      return c.json(
        {
          status: 'error' as const,
          code: 'INVALID_ABANDON_REQUEST',
          message: 'Missing attemptId.',
        },
        400
      );
    }
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const response = await abandonDailyAttempt({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
      attemptId: raw['attemptId'],
    });
    return c.json(response);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.get('/daily/results', async (c) => {
  try {
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const status = await getDailyStatus({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
    });
    return c.json({
      challengeId: status.targetChallengeId,
      displayNumber: status.targetDisplayNumber,
      summary: status.completedSummary,
      mode: status.completedAttemptMode,
      rank: status.completedRank,
      totalParticipants: status.completedTotalParticipants,
      personalStats: status.personalStats,
      communityStats: status.communityStats,
    });
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.get('/daily/leaderboard', async (c) => {
  try {
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const store = createDevvitRedisAdapter();
    const resolved = await resolveChallengeContext(
      store,
      caller.postId,
      settings,
      Date.now()
    );
    const requested = c.req.query('challengeId');
    const challengeId =
      requested && isDailyChallengeId(requested)
        ? requested
        : resolved.targetChallengeId;
    const utcDate =
      utcDateFromChallengeId(challengeId) ?? resolved.targetUtcDate;
    const displayNumber =
      challengeId === resolved.targetChallengeId
        ? resolved.targetDisplayNumber
        : resolved.todayDisplayNumber;
    const board = await readDailyLeaderboard({
      store,
      challengeId,
      displayNumber,
      callerUserId: caller.userId,
    });
    return c.json({
      ...board,
      utcDate,
    });
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.get('/daily/share-preview', async (c) => {
  try {
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const preview = await getSharePreviewForCaller({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
    });
    return c.json(preview);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.post('/daily/share', async (c) => {
  try {
    const [caller, settings] = await Promise.all([
      resolveRuntimeCallerIdentity(),
      loadRuntimeDailySettings(),
    ]);
    const response = await shareScorecardForCaller({
      store: createDevvitRedisAdapter(),
      caller,
      settings,
      redditGateway: createLiveRedditPostGateway(),
    });
    return c.json(response);
  } catch (error) {
    return handleDailyError(c, error);
  }
});

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const [count, username] = await Promise.all([
      redis.get('count'),
      reddit.getCurrentUsername(),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});
