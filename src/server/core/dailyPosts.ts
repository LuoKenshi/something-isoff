import {
  computeDailyDisplayNumber,
  DAILY_RETENTION_SECONDS,
  dailyChallengeIdFromUtcDate,
  formatDailyPostTitle,
  normalizeDailyEpoch,
  utcDateString,
  type DailySharePreviewResponse,
  type DailyShareResponse,
} from '../../shared/dailyContract.ts';
import type { SessionEvaluationSummary } from '../../shared/game/sessionTypes.ts';
import { readPersonalStats } from './dailyRankings.ts';
import {
  ensureDailyManifest,
  getOfficialCompletedAttempt,
  postByIdKey,
  resolveChallengeContext,
  type DailyCallerIdentity,
  type DailyServiceSettings,
} from './dailyService.ts';
import { isSetNxSucceeded, type RedisStoreAdapter } from './redisStore.ts';

export type StoredDailyPostRecord = {
  readonly challengeId: string;
  readonly utcDate: string;
  readonly displayNumber: number;
  readonly postId: string;
  readonly pinnedCommentId: string | null;
  readonly createdAtMs: number;
  readonly creatorType: string;
};

export type RedditPostGateway = {
  submitCustomPost(params: {
    readonly title: string;
    readonly postData: {
      readonly challengeId: string;
      readonly utcDate: string;
      readonly displayNumber: number;
    };
  }): Promise<{ readonly id: string }>;
  submitComment(params: {
    readonly parentId: string;
    readonly text: string;
    readonly runAs: 'APP' | 'USER';
  }): Promise<{ readonly id: string; readonly permalink?: string }>;
  distinguishComment(commentId: string): Promise<void>;
  findDailyPost?(challengeId: string): Promise<{ readonly id: string } | null>;
  recoverScoreThread?(
    postId: string,
    challengeId: string,
    text: string,
    storedId: string | null
  ): Promise<string | null>;
};

export function dailyPostRecordKey(challengeId: string): string {
  return `daily:post:v1:${challengeId}`;
}

export function dailyPostLockKey(challengeId: string): string {
  return `daily:postLock:v1:${challengeId}`;
}

export function dailyShareGuardKey(
  challengeId: string,
  userId: string
): string {
  return `daily:shared:v1:${challengeId}:${userId}`;
}

function isStoredDailyPostRecord(
  value: unknown
): value is StoredDailyPostRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    'challengeId' in value &&
    typeof value.challengeId === 'string' &&
    'utcDate' in value &&
    typeof value.utcDate === 'string' &&
    'displayNumber' in value &&
    typeof value.displayNumber === 'number' &&
    'postId' in value &&
    typeof value.postId === 'string'
  );
}

export async function readDailyPostRecord(
  store: RedisStoreAdapter,
  challengeId: string
): Promise<StoredDailyPostRecord | null> {
  const raw = await store.get(dailyPostRecordKey(challengeId));
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isStoredDailyPostRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function buildSpoilerFreeScorecardText(params: {
  readonly displayNumber: number;
  readonly summary: SessionEvaluationSummary;
  readonly currentStreak: number;
}): string {
  const dayLabel = String(
    Math.max(1, Math.floor(params.displayNumber))
  ).padStart(3, '0');
  const score = Math.max(
    0,
    Math.round(params.summary.provisionalMetrics.provisionalScore)
  );
  const scoreFormatted = score.toLocaleString('en-US');
  const accuracy =
    params.summary.provisionalMetrics.accuracyPercent !== null
      ? `${Math.round(params.summary.provisionalMetrics.accuracyPercent)}%`
      : '—';
  const anomaliesFound = params.summary.correctDiscoveries;
  const streak = Math.max(1, Math.floor(params.currentStreak));
  const streakUnit = streak === 1 ? 'day' : 'days';

  return [
    `Something isoff — Daily Mystery #${dayLabel}`,
    `Score: ${scoreFormatted} / 1,000 | Accuracy: ${accuracy}`,
    `Anomalies Found: ${anomaliesFound} | Streak: ${streak} ${streakUnit}`,
  ].join('\n');
}

function buildPinnedThreadStarterText(displayNumber: number): string {
  const dayLabel = String(Math.max(1, Math.floor(displayNumber))).padStart(
    3,
    '0'
  );
  return [
    `**Daily Mystery #${dayLabel} — Investigator Score Thread**`,
    '',
    'Completed today’s three realities? Use **Share to Comments** inside the game results screen to post your spoiler-free scorecard here.',
    '',
    'Please keep replies free of unmarked anomaly spoilers for fellow investigators!',
  ].join('\n');
}

/**
 * Idempotently creates/recovers today's Reddit Daily Mystery post and pinned score thread comment.
 * Handles partial failures cleanly so a retry finishes creating only any missing piece.
 */
export async function ensureDailyMysteryPost(params: {
  readonly store: RedisStoreAdapter;
  readonly redditGateway: RedditPostGateway;
  readonly settings: DailyServiceSettings;
  readonly creatorType: string;
  readonly nowMs?: number;
}): Promise<{
  readonly record: StoredDailyPostRecord;
  readonly createdPost: boolean;
  readonly createdComment: boolean;
}> {
  const nowMs =
    params.nowMs ??
    (params.settings.nowProvider ? params.settings.nowProvider() : Date.now());
  const utcDate = utcDateString(new Date(nowMs));
  const challengeId = dailyChallengeIdFromUtcDate(utcDate);
  const displayNumber = computeDailyDisplayNumber(
    utcDate,
    normalizeDailyEpoch(params.settings.dailyEpochUtc)
  );

  // Guarantee immutable manifest before opening the post
  await ensureDailyManifest(params.store, utcDate, params.settings, nowMs);

  const existing = await readDailyPostRecord(params.store, challengeId);
  if (
    existing &&
    existing.postId &&
    existing.pinnedCommentId &&
    !params.redditGateway.recoverScoreThread
  ) {
    return {
      record: existing,
      createdPost: false,
      createdComment: false,
    };
  }

  const lockKey = dailyPostLockKey(challengeId);
  const lockAcquired = await params.store.set(lockKey, params.creatorType, {
    nx: true,
    expiration: new Date(nowMs + 60_000),
  });
  if (!isSetNxSucceeded(lockAcquired)) {
    const raced = await readDailyPostRecord(params.store, challengeId);
    if (raced) {
      return {
        record: raced,
        createdPost: false,
        createdComment: false,
      };
    }
    throw new Error('Daily Mystery post creation already in progress.');
  }

  try {
    let record = await readDailyPostRecord(params.store, challengeId);
    let createdPost = false;
    let createdComment = false;
    const expiry = new Date(nowMs + DAILY_RETENTION_SECONDS * 1000);

    if (!record) {
      const recoveredPost =
        await params.redditGateway.findDailyPost?.(challengeId);
      const created =
        recoveredPost ??
        (await params.redditGateway.submitCustomPost({
          title: formatDailyPostTitle(displayNumber),
          postData: {
            challengeId,
            utcDate,
            displayNumber,
          },
        }));
      createdPost = !recoveredPost;
      record = {
        challengeId,
        utcDate,
        displayNumber,
        postId: created.id,
        pinnedCommentId: null,
        createdAtMs: nowMs,
        creatorType: params.creatorType,
      };
      await Promise.all([
        params.store.set(
          dailyPostRecordKey(challengeId),
          JSON.stringify(record),
          { expiration: expiry }
        ),
        params.store.set(
          postByIdKey(created.id),
          JSON.stringify({ challengeId, utcDate, displayNumber }),
          { expiration: expiry }
        ),
      ]);
    }

    if (params.redditGateway.recoverScoreThread) {
      const recoveredId = await params.redditGateway.recoverScoreThread(
        record.postId,
        challengeId,
        buildPinnedThreadStarterText(displayNumber),
        record.pinnedCommentId
      );
      record = { ...record, pinnedCommentId: recoveredId };
      await params.store.set(
        dailyPostRecordKey(challengeId),
        JSON.stringify(record),
        { expiration: expiry }
      );
    }
    if (!record.pinnedCommentId) {
      const comment = await params.redditGateway.submitComment({
        parentId: record.postId,
        text: buildPinnedThreadStarterText(displayNumber),
        runAs: 'APP',
      });
      createdComment = true;
      try {
        await params.redditGateway.distinguishComment(comment.id);
      } catch {
        // Non-fatal if moderator distinguish permission is pending
      }
      record = {
        ...record,
        pinnedCommentId: comment.id,
      };
      await params.store.set(
        dailyPostRecordKey(challengeId),
        JSON.stringify(record),
        { expiration: expiry }
      );
    }

    return {
      record,
      createdPost,
      createdComment,
    };
  } finally {
    await params.store.del(lockKey).catch(() => undefined);
  }
}

export async function getSharePreviewForCaller(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
}): Promise<DailySharePreviewResponse> {
  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const context = await resolveChallengeContext(
    params.store,
    params.caller.postId,
    params.settings,
    nowMs
  );

  if (!params.caller.userId) {
    return {
      challengeId: context.targetChallengeId,
      displayNumber: context.targetDisplayNumber,
      scoreText: '',
      alreadyShared: false,
      pinnedCommentExists: false,
      shareBlockedReason: 'Sign in to Reddit to share your scorecard.',
    };
  }

  const official = await getOfficialCompletedAttempt({
    store: params.store,
    challengeId: context.targetChallengeId,
    userId: params.caller.userId,
  });
  if (!official || !official.completedSummary) {
    return {
      challengeId: context.targetChallengeId,
      displayNumber: context.targetDisplayNumber,
      scoreText: '',
      alreadyShared: false,
      pinnedCommentExists: false,
      shareBlockedReason:
        'Complete today’s official Daily Mystery before sharing a scorecard.',
    };
  }

  const [personalStats, postRec, alreadyRaw] = await Promise.all([
    readPersonalStats(params.store, params.caller.userId),
    readDailyPostRecord(params.store, context.targetChallengeId),
    params.store.get(
      dailyShareGuardKey(context.targetChallengeId, params.caller.userId)
    ),
  ]);

  const scoreText = buildSpoilerFreeScorecardText({
    displayNumber: context.targetDisplayNumber,
    summary: official.completedSummary,
    currentStreak: Math.max(1, personalStats.currentStreak),
  });

  const pinnedCommentExists = Boolean(postRec?.pinnedCommentId);
  let shareBlockedReason: string | null = null;
  if (alreadyRaw) {
    shareBlockedReason =
      'You have already shared your scorecard for this Daily Mystery.';
  } else if (!pinnedCommentExists) {
    shareBlockedReason =
      'Score sharing is temporarily unavailable. You can still copy your score.';
  }

  return {
    challengeId: context.targetChallengeId,
    displayNumber: context.targetDisplayNumber,
    scoreText,
    alreadyShared: Boolean(alreadyRaw),
    pinnedCommentExists,
    ...(postRec
      ? {
          officialPostUrl: `https://www.reddit.com/comments/${postRec.postId.replace(/^t3_/, '')}`,
        }
      : {}),
    shareBlockedReason,
  };
}

export async function shareScorecardForCaller(params: {
  readonly store: RedisStoreAdapter;
  readonly caller: DailyCallerIdentity;
  readonly settings: DailyServiceSettings;
  readonly redditGateway: RedditPostGateway;
}): Promise<DailyShareResponse> {
  const preview = await getSharePreviewForCaller({
    store: params.store,
    caller: params.caller,
    settings: params.settings,
  });

  if (!params.caller.userId) {
    return {
      shared: false,
      alreadyShared: false,
      scoreText: preview.scoreText,
      fallbackReason: preview.shareBlockedReason ?? 'Sign in required.',
    };
  }

  if (preview.alreadyShared) {
    return {
      shared: false,
      alreadyShared: true,
      scoreText: preview.scoreText,
      fallbackReason:
        preview.shareBlockedReason ??
        'You have already shared today’s scorecard.',
    };
  }

  if (preview.shareBlockedReason) {
    return {
      shared: false,
      alreadyShared: false,
      scoreText: preview.scoreText,
      fallbackReason: preview.shareBlockedReason,
    };
  }

  const postRec = await readDailyPostRecord(params.store, preview.challengeId);
  const parentId = postRec?.pinnedCommentId;
  if (!parentId) {
    return {
      shared: false,
      alreadyShared: false,
      scoreText: preview.scoreText,
      fallbackReason:
        'Score sharing is temporarily unavailable. You can still copy your score.',
    };
  }

  const nowMs = params.settings.nowProvider
    ? params.settings.nowProvider()
    : Date.now();
  const guardKey = dailyShareGuardKey(
    preview.challengeId,
    params.caller.userId
  );
  const acquired = await params.store.set(guardKey, 'pending', {
    nx: true,
    expiration: new Date(nowMs + DAILY_RETENTION_SECONDS * 1000),
  });
  if (!isSetNxSucceeded(acquired)) {
    return {
      shared: false,
      alreadyShared: true,
      scoreText: preview.scoreText,
      fallbackReason: 'You have already shared today’s scorecard.',
    };
  }

  try {
    const comment = await params.redditGateway.submitComment({
      parentId,
      text: preview.scoreText,
      runAs: 'USER',
    });
    await params.store.set(
      guardKey,
      JSON.stringify({
        commentId: comment.id,
        sharedAtMs: nowMs,
      }),
      { expiration: new Date(nowMs + DAILY_RETENTION_SECONDS * 1000) }
    );
    return {
      shared: true,
      alreadyShared: false,
      commentId: comment.id,
      ...(comment.permalink ? { commentPermalink: comment.permalink } : {}),
      scoreText: preview.scoreText,
    };
  } catch (error) {
    // Release NX guard so failed permission/network attempts can use Copy Score or retry
    await params.store.del(guardKey).catch(() => undefined);
    console.warn('User-attributed score sharing failed', error);
    const reason =
      'Score sharing is temporarily unavailable. You can still copy your score.';
    return {
      shared: false,
      alreadyShared: false,
      scoreText: preview.scoreText,
      fallbackReason: reason,
    };
  }
}
