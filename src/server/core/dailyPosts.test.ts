import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSpoilerFreeScorecardText,
  ensureDailyMysteryPost,
  getSharePreviewForCaller,
  shareScorecardForCaller,
  type RedditPostGateway,
} from './dailyPosts.ts';
import {
  ensureDailyManifest,
  startOrResumeDailyAttempt,
  submitDailyReality,
  type DailyServiceSettings,
} from './dailyService.ts';
import { SCENARIO_NORMAL } from '../../shared/game/scenarios.ts';
import { dailyChallengeIdFromUtcDate } from '../../shared/dailyContract.ts';
import { InMemoryRedisStore } from './redisStore.ts';

void describe('dailyPosts idempotent creation & spoiler-free user sharing', () => {
  void it('creates one Daily Mystery post + one pinned comment idempotently and recovers from partial failure', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 0, 1, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings: DailyServiceSettings = {
      enforceDailyLockout: false,
      dailyEpochUtc: '2026-12-01',
      developerTestingUsers: [],
      nowProvider: () => nowRef.ms,
    };

    let postCount = 0;
    let commentCount = 0;
    let failFirstComment = true;
    const submittedTitles: string[] = [];

    const gateway: RedditPostGateway = {
      async submitCustomPost({ title }) {
        postCount += 1;
        submittedTitles.push(title);
        return { id: `t3_post_${postCount}` };
      },
      async submitComment({ runAs }) {
        if (runAs === 'APP' && failFirstComment) {
          failFirstComment = false;
          throw new Error('Transient comment timeout');
        }
        commentCount += 1;
        return { id: `t1_comment_${commentCount}` };
      },
      async distinguishComment() {
        return;
      },
    };

    // First attempt creates post then fails on comment
    await assert.rejects(() =>
      ensureDailyMysteryPost({
        store,
        redditGateway: gateway,
        settings,
        creatorType: 'scheduler',
      })
    );
    assert.equal(postCount, 1);

    // Recovery retry reuses existing postId and creates missing pinned comment without duplicate post!
    const recovered = await ensureDailyMysteryPost({
      store,
      redditGateway: gateway,
      settings,
      creatorType: 'menu',
    });
    assert.equal(postCount, 1);
    assert.equal(commentCount, 1);
    assert.equal(recovered.createdPost, false);
    assert.equal(recovered.createdComment, true);
    assert.equal(submittedTitles[0], 'Something isoff — Daily Mystery #007');

    // Subsequent call is a total no-op
    const third = await ensureDailyMysteryPost({
      store,
      redditGateway: gateway,
      settings,
      creatorType: 'on-app-install',
    });
    assert.equal(postCount, 1);
    assert.equal(commentCount, 1);
    assert.equal(third.createdPost, false);
    assert.equal(third.createdComment, false);
  });

  void it('builds spoiler-free scorecards, prevents duplicate shares, and handles runAs USER fallback cleanly', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 15, 0, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings: DailyServiceSettings = {
      enforceDailyLockout: false,
      dailyEpochUtc: '2026-12-01',
      developerTestingUsers: [],
      nowProvider: () => nowRef.ms,
    };

    const userComments: string[] = [];
    let denyUserGrant = true;
    const gateway: RedditPostGateway = {
      async submitCustomPost() {
        return { id: 't3_daily7' };
      },
      async submitComment({ runAs, text }) {
        if (runAs === 'USER') {
          if (denyUserGrant) {
            throw new Error('Missing SUBMIT_COMMENT user approval');
          }
          userComments.push(text);
          return {
            id: 't1_user_share',
            permalink: '/r/test/comments/daily7/_/user_share/',
          };
        }
        return { id: 't1_pinned_7' };
      },
      async distinguishComment() {
        return;
      },
    };

    await ensureDailyMysteryPost({
      store,
      redditGateway: gateway,
      settings,
      creatorType: 'menu',
    });

    const day7Id = dailyChallengeIdFromUtcDate('2026-12-07');
    const man7 = await ensureDailyManifest(store, '2026-12-07', settings);
    await store.set(
      `daily:manifest:v1:${day7Id}`,
      JSON.stringify({
        ...man7,
        manifest: {
          ...man7.manifest,
          realities: man7.manifest.realities.map((r) => ({
            ...r,
            scenario: { ...SCENARIO_NORMAL, id: `n-${r.index}`, anomalies: [] },
          })),
        },
      })
    );

    const caller = {
      userId: 't2_sharer',
      username: 'Sharer',
      isModerator: false,
      postId: 't3_daily7',
    };

    const started = await startOrResumeDailyAttempt({
      store,
      caller,
      settings,
    });
    let current = started.attempt;
    for (let i = 0; i < 3; i += 1) {
      const sub = await submitDailyReality({
        store,
        caller,
        settings,
        request: {
          attemptId: current.attemptId,
          revision: current.revision,
          realityIndex: i,
          timedOut: false,
          realityElapsedSeconds: 4,
          declaredStable: true,
          drafts: [],
          deltaEvents: [],
        },
      });
      if (sub.attempt) current = sub.attempt;
    }

    const preview = await getSharePreviewForCaller({ store, caller, settings });
    assert.equal(preview.alreadyShared, false);
    assert.equal(preview.pinnedCommentExists, true);
    assert.match(preview.scoreText, /^Something isoff — Daily Mystery #007/);
    assert.match(preview.scoreText, /Score: 1,000 \/ 1,000 \| Accuracy: 100%/);
    assert.match(preview.scoreText, /Anomalies Found: 0 \| Streak: 1 day/);
    assert.doesNotMatch(preview.scoreText, /A0|Mirror|Clock|Wardrobe/i);

    // Permission failure returns clean fallback & releases NX guard
    const denied = await shareScorecardForCaller({
      store,
      caller,
      settings,
      redditGateway: gateway,
    });
    assert.equal(denied.shared, false);
    assert.equal(denied.alreadyShared, false);
    assert.ok(denied.fallbackReason);

    // Retry succeeds once granted, then second attempt is blocked as alreadyShared
    denyUserGrant = false;
    const shared = await shareScorecardForCaller({
      store,
      caller,
      settings,
      redditGateway: gateway,
    });
    assert.equal(shared.shared, true);
    assert.equal(shared.commentId, 't1_user_share');
    assert.equal(userComments.length, 1);

    const duplicate = await shareScorecardForCaller({
      store,
      caller,
      settings,
      redditGateway: gateway,
    });
    assert.equal(duplicate.shared, false);
    assert.equal(duplicate.alreadyShared, true);
    assert.equal(userComments.length, 1);

    const pluralText = buildSpoilerFreeScorecardText({
      displayNumber: 12,
      summary: {
        sessionId: 'x',
        sessionLabel: 'x',
        mode: 'standard',
        status: 'completed',
        realitiesCompleted: 3,
        totalRealities: 3,
        totalInvestigationSeconds: 100,
        correctDiscoveries: 5,
        incorrectDeductions: 1,
        insufficientEvidenceDeductions: 0,
        partialCompounds: 0,
        confirmedCompounds: 0,
        missedAnomalies: 1,
        correctStableDeclarations: 0,
        incorrectStableDeclarations: 0,
        noAssessmentCount: 0,
        accuracyPercent: 83,
        provisionalMetrics: {
          scoringVersion: 'score-v2',
          rawPoints: 480,
          maxRawPoints: 600,
          provisionalScore: 800,
          accuracyPercent: 83,
          correctDeductions: 5,
          incorrectDeductions: 1,
          missedAnomalies: 1,
          pendingTechnicalEvaluations: 0,
        },
        realityResults: [],
      },
      currentStreak: 4,
    });
    assert.match(pluralText, /#012/);
    assert.match(pluralText, /Streak: 4 days$/);
  });
});

void it('recovers an existing score parent after lost metadata without reposting', async () => {
  const store = new InMemoryRedisStore();
  const settings: DailyServiceSettings = {
    enforceDailyLockout: true,
    dailyEpochUtc: '2026-12-01',
    developerTestingUsers: [],
    nowProvider: () => Date.UTC(2026, 11, 8),
  };
  let submitted = 0;
  const gateway: RedditPostGateway = {
    async findDailyPost() {
      return { id: 't3_recovered' };
    },
    async recoverScoreThread(postId, challengeId) {
      assert.equal(postId, 't3_recovered');
      assert.equal(challengeId, 'daily-v1-2026-12-08');
      return 't1_existing_parent';
    },
    async submitCustomPost() {
      submitted++;
      return { id: 't3_new' };
    },
    async submitComment() {
      submitted++;
      return { id: 't1_new' };
    },
    async distinguishComment() {},
  };
  const result = await ensureDailyMysteryPost({
    store,
    settings,
    redditGateway: gateway,
    creatorType: 'recovery',
  });
  assert.equal(result.record.pinnedCommentId, 't1_existing_parent');
  assert.equal(submitted, 0);
  const again = await ensureDailyMysteryPost({
    store,
    settings,
    redditGateway: gateway,
    creatorType: 'retry',
  });
  assert.deepEqual(again.record, result.record);
  assert.equal(submitted, 0);
});
