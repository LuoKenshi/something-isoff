import { isT3 } from '@devvit/shared-types/tid.js';
import { context, reddit, redis, settings } from '@devvit/web/server';
import {
  DEFAULT_DAILY_EPOCH_UTC,
  normalizeDailyEpoch,
} from '../../shared/dailyContract.ts';
import type {
  DailyCallerIdentity,
  DailyServiceSettings,
} from './dailyService.ts';
import type { RedisStoreAdapter } from './redisStore.ts';

/**
 * Exposes `@devvit/web/server`'s `redis` client as a clean `RedisStoreAdapter` without type casts.
 */
export function createDevvitRedisAdapter(): RedisStoreAdapter {
  return redis;
}

function parseBoolSetting(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const norm = value.trim().toLowerCase();
    if (norm === 'true') return true;
    if (norm === 'false') return false;
  }
  return fallback;
}

function parseTesterList(value: unknown): readonly string[] {
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export async function loadRuntimeDailySettings(): Promise<
  DailyServiceSettings & { readonly enableDailyScheduler: boolean }
> {
  let all: Record<string, unknown>;
  try {
    all = await settings.getAll();
  } catch {
    all = {};
  }

  // Release policy is mandatory even if an installation retains an old false setting.
  const enforceDailyLockout = true;
  const enableDailyScheduler =
    context.subredditName?.toLowerCase() === 'something_isoff_dev' ||
    parseBoolSetting(all['enableDailyScheduler'], false);
  const dailyEpochUtc = normalizeDailyEpoch(
    typeof all['dailyEpochUtc'] === 'string'
      ? all['dailyEpochUtc']
      : DEFAULT_DAILY_EPOCH_UTC
  );
  const developerTestingUsers = parseTesterList(all['developerTestingUsers']);

  return {
    enforceDailyLockout,
    enableDailyScheduler,
    dailyEpochUtc,
    developerTestingUsers,
    lookupPostChallenge: async (postId: string) => {
      if (!isT3(postId)) return null;
      try {
        const post = await reddit.getPostById(postId);
        const pd = await post.getPostData();
        if (
          pd &&
          typeof pd['challengeId'] === 'string' &&
          typeof pd['utcDate'] === 'string' &&
          typeof pd['displayNumber'] === 'number'
        ) {
          return {
            challengeId: pd['challengeId'],
            utcDate: pd['utcDate'],
            displayNumber: pd['displayNumber'],
          };
        }
        return null;
      } catch {
        return null;
      }
    },
  };
}

export async function resolveRuntimeCallerIdentity(): Promise<DailyCallerIdentity> {
  const userId = context.userId ?? null;
  let username: string | null = null;
  let isModerator = false;

  if (userId) {
    try {
      username = (await reddit.getCurrentUsername()) ?? null;
    } catch {
      username = null;
    }

    if (context.subredditName && username) {
      try {
        const user = await reddit.getCurrentUser();
        if (user) {
          const perms = await user.getModPermissionsForSubreddit(
            context.subredditName
          );
          isModerator = Array.isArray(perms) && perms.length > 0;
        }
      } catch {
        isModerator = false;
      }
    }
  }

  return {
    userId,
    username,
    isModerator,
    postId: context.postId ?? null,
  };
}
