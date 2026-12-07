import {
  DAILY_RETENTION_SECONDS,
  type DailyCommunityStats,
  type DailyLeaderboardEntry,
  type DailyLeaderboardResponse,
  type DailyPersonalStats,
  previousUtcDateString,
  utcDateFromChallengeId,
} from '../../shared/dailyContract.ts';
import type { SessionEvaluationSummary } from '../../shared/game/sessionTypes.ts';
import {
  isSetNxSucceeded,
  runWatchedTransaction,
  type RedisStoreAdapter,
} from './redisStore.ts';

type StoredBoardMeta = {
  readonly username: string;
  readonly score: number;
  readonly accuracyPercent: number | null;
  readonly correctDiscoveries: number;
  readonly completedAtMs: number;
};

const MAX_LEADERBOARD_ENTRIES = 50;

export function leaderboardKey(challengeId: string): string {
  return `daily:board:v1:${challengeId}`;
}

export function leaderboardMetaKey(challengeId: string): string {
  return `daily:boardMeta:v1:${challengeId}`;
}

export function communityStatsKey(challengeId: string): string {
  return `daily:community:v1:${challengeId}`;
}

export function userStatsKey(userId: string): string {
  return `daily:userStats:v1:${userId}`;
}

export function officialFinalizedGuardKey(
  challengeId: string,
  userId: string
): string {
  return `daily:finalizedGuard:v1:${challengeId}:${userId}`;
}

export function defaultPersonalStats(): DailyPersonalStats {
  return {
    currentStreak: 0,
    bestStreak: 0,
    personalBestScore: null,
    personalBestAccuracy: null,
    totalCompleted: 0,
    lastCompletedUtcDate: null,
  };
}

function parsePersonalStats(raw: string | undefined): DailyPersonalStats {
  if (!raw) return defaultPersonalStats();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return defaultPersonalStats();
    }
    const rec = parsed;
    const currentStreak =
      'currentStreak' in rec && typeof rec.currentStreak === 'number'
        ? rec.currentStreak
        : 0;
    const bestStreak =
      'bestStreak' in rec && typeof rec.bestStreak === 'number'
        ? rec.bestStreak
        : 0;
    const personalBestScore =
      'personalBestScore' in rec && typeof rec.personalBestScore === 'number'
        ? rec.personalBestScore
        : null;
    const personalBestAccuracy =
      'personalBestAccuracy' in rec &&
      typeof rec.personalBestAccuracy === 'number'
        ? rec.personalBestAccuracy
        : null;
    const totalCompleted =
      'totalCompleted' in rec && typeof rec.totalCompleted === 'number'
        ? rec.totalCompleted
        : 0;
    const lastCompletedUtcDate =
      'lastCompletedUtcDate' in rec &&
      typeof rec.lastCompletedUtcDate === 'string'
        ? rec.lastCompletedUtcDate
        : null;
    return {
      currentStreak,
      bestStreak,
      personalBestScore,
      personalBestAccuracy,
      totalCompleted,
      lastCompletedUtcDate,
    };
  } catch {
    return defaultPersonalStats();
  }
}

function parseBoardMeta(raw: string | undefined): StoredBoardMeta | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    if (
      'username' in parsed &&
      typeof parsed.username === 'string' &&
      'score' in parsed &&
      typeof parsed.score === 'number' &&
      'correctDiscoveries' in parsed &&
      typeof parsed.correctDiscoveries === 'number' &&
      'completedAtMs' in parsed &&
      typeof parsed.completedAtMs === 'number'
    ) {
      const accuracyPercent =
        'accuracyPercent' in parsed &&
        typeof parsed.accuracyPercent === 'number'
          ? parsed.accuracyPercent
          : null;
      return {
        username: parsed.username,
        score: parsed.score,
        accuracyPercent,
        correctDiscoveries: parsed.correctDiscoveries,
        completedAtMs: parsed.completedAtMs,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function readPersonalStats(
  store: RedisStoreAdapter,
  userId: string
): Promise<DailyPersonalStats> {
  return parsePersonalStats(await store.get(userStatsKey(userId)));
}

export async function readCommunityStats(
  store: RedisStoreAdapter,
  challengeId: string
): Promise<DailyCommunityStats> {
  const hash = await store.hGetAll(communityStatsKey(challengeId));
  const completions = Number(hash['completions'] ?? '0');
  if (!Number.isFinite(completions) || completions <= 0) {
    return {
      completions: 0,
      averageScore: null,
      perfectScores: 0,
      accuracyAveragePercent: null,
    };
  }
  const totalScore = Number(hash['totalScore'] ?? '0');
  const totalAccuracy = Number(hash['totalAccuracy'] ?? '0');
  const accuracyCount = Number(hash['accuracyCount'] ?? '0');
  const perfectScores = Number(hash['perfectScores'] ?? '0');
  return {
    completions,
    averageScore: Math.round(totalScore / completions),
    perfectScores: Number.isFinite(perfectScores) ? perfectScores : 0,
    accuracyAveragePercent:
      accuracyCount > 0 ? Math.round(totalAccuracy / accuracyCount) : null,
  };
}

/**
 * Atomically records an official daily completion into leaderboard, personal stats/streaks,
 * and aggregate community stats. Idempotent per (challengeId, userId).
 */
export async function recordOfficialCompletionMetrics(params: {
  readonly store: RedisStoreAdapter;
  readonly challengeId: string;
  readonly utcDate: string;
  readonly userId: string;
  readonly username: string;
  readonly summary: SessionEvaluationSummary;
  readonly completedAtMs: number;
}): Promise<{
  readonly recorded: boolean;
  readonly personalStats: DailyPersonalStats;
  readonly communityStats: DailyCommunityStats;
}> {
  const guardKey = officialFinalizedGuardKey(params.challengeId, params.userId);
  const expiresAt = new Date(
    params.completedAtMs + DAILY_RETENTION_SECONDS * 1000
  );
  const acquired = await params.store.set(
    guardKey,
    String(params.completedAtMs),
    {
      nx: true,
      expiration: expiresAt,
    }
  );
  if (!isSetNxSucceeded(acquired)) {
    const [personalStats, communityStats] = await Promise.all([
      readPersonalStats(params.store, params.userId),
      readCommunityStats(params.store, params.challengeId),
    ]);
    return {
      recorded: false,
      personalStats,
      communityStats,
    };
  }

  const score = Math.max(
    0,
    Math.round(params.summary.provisionalMetrics.provisionalScore)
  );
  const accuracyPercent = params.summary.provisionalMetrics.accuracyPercent;
  const boardKey = leaderboardKey(params.challengeId);
  const metaKey = leaderboardMetaKey(params.challengeId);
  const commKey = communityStatsKey(params.challengeId);
  const statsKey = userStatsKey(params.userId);

  const meta: StoredBoardMeta = {
    username: params.username,
    score,
    accuracyPercent,
    correctDiscoveries: params.summary.correctDiscoveries,
    completedAtMs: params.completedAtMs,
  };

  // Write leaderboard member + meta + community counters atomically on watch conflict
  await runWatchedTransaction(
    params.store,
    [boardKey, metaKey, commKey],
    async (boardTx) => {
      await boardTx.multi();
      await boardTx.zAdd(boardKey, { member: params.userId, score });
      await boardTx.hSet(metaKey, { [params.userId]: JSON.stringify(meta) });
      await boardTx.hIncrBy(commKey, 'completions', 1);
      await boardTx.hIncrBy(commKey, 'totalScore', score);
      if (accuracyPercent !== null) {
        await boardTx.hIncrBy(
          commKey,
          'totalAccuracy',
          Math.round(accuracyPercent)
        );
        await boardTx.hIncrBy(commKey, 'accuracyCount', 1);
      }
      if (score >= 1000) {
        await boardTx.hIncrBy(commKey, 'perfectScores', 1);
      }
      await boardTx.expire(boardKey, DAILY_RETENTION_SECONDS);
      await boardTx.expire(metaKey, DAILY_RETENTION_SECONDS);
      await boardTx.expire(commKey, DAILY_RETENTION_SECONDS);
      return { result: undefined };
    }
  );

  // Atomically update user's personal streak + personal bests
  const updatedStats = await runWatchedTransaction(
    params.store,
    [statsKey],
    async (tx) => {
      const current = parsePersonalStats(await params.store.get(statsKey));
      let nextCurrentStreak = current.currentStreak;
      if (current.lastCompletedUtcDate !== params.utcDate) {
        if (
          current.lastCompletedUtcDate === previousUtcDateString(params.utcDate)
        ) {
          nextCurrentStreak = current.currentStreak + 1;
        } else {
          nextCurrentStreak = 1;
        }
      }
      const nextBestStreak = Math.max(current.bestStreak, nextCurrentStreak);
      const nextBestScore =
        current.personalBestScore === null
          ? score
          : Math.max(current.personalBestScore, score);
      const nextBestAccuracy =
        accuracyPercent === null
          ? current.personalBestAccuracy
          : current.personalBestAccuracy === null
            ? accuracyPercent
            : Math.max(current.personalBestAccuracy, accuracyPercent);

      const nextStats: DailyPersonalStats = {
        currentStreak: nextCurrentStreak,
        bestStreak: nextBestStreak,
        personalBestScore: nextBestScore,
        personalBestAccuracy: nextBestAccuracy,
        totalCompleted:
          current.lastCompletedUtcDate === params.utcDate
            ? current.totalCompleted
            : current.totalCompleted + 1,
        lastCompletedUtcDate: params.utcDate,
      };
      await tx.multi();
      await tx.set(statsKey, JSON.stringify(nextStats));
      return { result: nextStats };
    }
  );

  const communityStats = await readCommunityStats(
    params.store,
    params.challengeId
  );

  return {
    recorded: true,
    personalStats: updatedStats,
    communityStats,
  };
}

/**
 * Computes exact competition rank (1, 1, 3 ties) for any member on a challenge board.
 */
export async function lookupCallerRank(
  store: RedisStoreAdapter,
  challengeId: string,
  userId: string
): Promise<{
  readonly rank: number | null;
  readonly score: number | null;
  readonly totalParticipants: number;
}> {
  const boardKey = leaderboardKey(challengeId);
  const [totalParticipants, memberScore] = await Promise.all([
    store.zCard(boardKey),
    store.zScore(boardKey, userId),
  ]);
  if (memberScore === undefined) {
    return {
      rank: null,
      score: null,
      totalParticipants,
    };
  }
  const strictlyHigher = await store.zRange(
    boardKey,
    memberScore + 0.001,
    1001,
    {
      by: 'score',
    }
  );
  return {
    rank: strictlyHigher.length + 1,
    score: memberScore,
    totalParticipants,
  };
}

/**
 * Returns top 50 ranked entries with competition-style ties plus caller rank/score if unranked in top 50.
 */
export async function readDailyLeaderboard(params: {
  readonly store: RedisStoreAdapter;
  readonly challengeId: string;
  readonly displayNumber: number;
  readonly callerUserId: string | null;
}): Promise<DailyLeaderboardResponse> {
  const boardKey = leaderboardKey(params.challengeId);
  const metaKey = leaderboardMetaKey(params.challengeId);
  const utcDate = utcDateFromChallengeId(params.challengeId) ?? '1970-01-01';

  const [rawTop, metaMap, totalParticipants, personalStats] = await Promise.all(
    [
      params.store.zRange(boardKey, 0, MAX_LEADERBOARD_ENTRIES - 1, {
        by: 'rank',
        reverse: true,
      }),
      params.store.hGetAll(metaKey),
      params.store.zCard(boardKey),
      params.callerUserId
        ? readPersonalStats(params.store, params.callerUserId)
        : Promise.resolve(null),
    ]
  );

  const entries: DailyLeaderboardEntry[] = [];
  let currentRank = 0;
  let lastScore: number | null = null;

  for (let i = 0; i < rawTop.length; i += 1) {
    const row = rawTop[i];
    if (!row) continue;
    if (lastScore === null || row.score !== lastScore) {
      currentRank = i + 1;
      lastScore = row.score;
    }
    const parsedMeta = parseBoardMeta(metaMap[row.member]);
    const username =
      parsedMeta?.username && parsedMeta.username.trim().length > 0
        ? parsedMeta.username
        : row.member;
    entries.push({
      rank: currentRank,
      userId: row.member,
      username,
      score: Math.round(row.score),
      accuracyPercent: parsedMeta?.accuracyPercent ?? null,
      correctDiscoveries: parsedMeta?.correctDiscoveries ?? 0,
      isCurrentUser:
        params.callerUserId !== null && row.member === params.callerUserId,
    });
  }

  let callerEntry: DailyLeaderboardEntry | null =
    entries.find((e) => e.isCurrentUser) ?? null;

  if (callerEntry === null && params.callerUserId !== null) {
    const callerLookup = await lookupCallerRank(
      params.store,
      params.challengeId,
      params.callerUserId
    );
    if (callerLookup.rank !== null && callerLookup.score !== null) {
      const parsedMeta = parseBoardMeta(metaMap[params.callerUserId]);
      callerEntry = {
        rank: callerLookup.rank,
        userId: params.callerUserId,
        username: parsedMeta?.username ?? params.callerUserId,
        score: Math.round(callerLookup.score),
        accuracyPercent: parsedMeta?.accuracyPercent ?? null,
        correctDiscoveries: parsedMeta?.correctDiscoveries ?? 0,
        isCurrentUser: true,
      };
    }
  }

  return {
    challengeId: params.challengeId,
    displayNumber: params.displayNumber,
    utcDate,
    entries,
    totalParticipants,
    callerEntry,
    personalStats,
  };
}
