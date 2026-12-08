import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  abandonDailyAttempt,
  checkpointDailyAttempt,
  DailyServiceError,
  deleteUserDailyData,
  ensureDailyManifest,
  getDailyStatus,
  pauseOrResumeDailyAttempt,
  resetDeveloperTestAttempt,
  startOrResumeDailyAttempt,
  submitDailyReality,
  type DailyCallerIdentity,
  type DailyServiceSettings,
} from './dailyService.ts';
import {
  readCommunityStats,
  readDailyLeaderboard,
  readPersonalStats,
} from './dailyRankings.ts';
import { dailyChallengeIdFromUtcDate } from '../../shared/dailyContract.ts';
import { SCENARIO_NORMAL } from '../../shared/game/scenarios.ts';
import { InMemoryRedisStore } from './redisStore.ts';

function makeSettings(
  nowRef: { ms: number },
  overrides: Partial<DailyServiceSettings> = {}
): DailyServiceSettings {
  return {
    enforceDailyLockout: false,
    dailyEpochUtc: '2026-12-01',
    developerTestingUsers: [],
    nowProvider: () => nowRef.ms,
    ...overrides,
  };
}

function makeUser(
  userId: string,
  username: string,
  extra: Partial<DailyCallerIdentity> = {}
): DailyCallerIdentity {
  return {
    userId,
    username,
    isModerator: false,
    postId: null,
    ...extra,
  };
}

void describe('dailyService authoritative persistence, timing & leaderboards', () => {
  void it('generates identical immutable manifests across concurrent callers and deduplicates consecutive UTC days', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 9, 0, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings = makeSettings(nowRef);

    const [a, b, c] = await Promise.all([
      ensureDailyManifest(store, '2026-12-07', settings),
      ensureDailyManifest(store, '2026-12-07', settings),
      ensureDailyManifest(store, '2026-12-07', settings),
    ]);

    assert.equal(a.identity.challengeId, 'daily-v1-2026-12-07');
    assert.equal(a.identity.displayNumber, 7);
    assert.deepEqual(a.manifest, b.manifest);
    assert.deepEqual(b.manifest, c.manifest);

    const nextDay = await ensureDailyManifest(store, '2026-12-08', settings);
    assert.equal(nextDay.identity.displayNumber, 8);
    assert.notEqual(nextDay.identity.challengeId, a.identity.challengeId);
  });

  void it('prevents concurrent duplicate official attempts and detects cross-device revision conflicts', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 10, 0, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings = makeSettings(nowRef, { enforceDailyLockout: true });
    const alice = makeUser('t2_alice', 'Alice');

    const [s1, s2] = await Promise.all([
      startOrResumeDailyAttempt({ store, caller: alice, settings }),
      startOrResumeDailyAttempt({ store, caller: alice, settings }),
    ]);
    assert.equal(s1.attempt.attemptId, s2.attempt.attemptId);
    assert.equal(s1.attempt.mode, 'official');

    // Tab 1 advances orientation -> investigating cleanly
    const cp1 = await checkpointDailyAttempt({
      store,
      caller: alice,
      settings,
      payload: {
        attemptId: s1.attempt.attemptId,
        revision: s1.attempt.revision,
        state: 'investigating',
        currentRealityIndex: 0,
        realityElapsedSeconds: 0,
        realityRemainingSeconds: 120,
        finalizingRemainingSeconds: 0,
        transitionRemainingSeconds: 0,
        totalInvestigationSeconds: 0,
        paused: false,
        pausedReason: 'none',
        ground: s1.attempt.ground,
        facing: s1.attempt.facing,
        objects: s1.attempt.objects,
        draftsByReality: s1.attempt.draftsByReality,
        stableByReality: s1.attempt.stableByReality,
        engine: s1.attempt.engine,
        deltaEvents: [],
        eventCursor: 0,
      },
    });
    assert.equal(cp1.revision, s1.attempt.revision + 1);
    assert.equal(cp1.attempt.state, 'investigating');

    // Stale Tab 2 still holding old revision gets 409 CONFLICT with latestAttempt
    await assert.rejects(
      () =>
        checkpointDailyAttempt({
          store,
          caller: alice,
          settings,
          payload: {
            attemptId: s1.attempt.attemptId,
            revision: s1.attempt.revision,
            state: 'investigating',
            currentRealityIndex: 0,
            realityElapsedSeconds: 0,
            realityRemainingSeconds: 120,
            finalizingRemainingSeconds: 0,
            transitionRemainingSeconds: 0,
            totalInvestigationSeconds: 0,
            paused: false,
            pausedReason: 'none',
            ground: s1.attempt.ground,
            facing: s1.attempt.facing,
            objects: s1.attempt.objects,
            draftsByReality: s1.attempt.draftsByReality,
            stableByReality: s1.attempt.stableByReality,
            engine: s1.attempt.engine,
            deltaEvents: [],
            eventCursor: 0,
          },
        }),
      (err: unknown) => {
        assert.ok(err instanceof DailyServiceError);
        assert.equal(err.statusCode, 409);
        assert.equal(err.code, 'REVISION_CONFLICT');
        assert.equal(err.latestAttempt?.revision, cp1.revision);
        return true;
      }
    );
  });

  void it('enforces server-authoritative timers: preserves pause, deducts unpaused gaps, expires 30s finalization, and expires at UTC midnight', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 23, 55, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings = makeSettings(nowRef);
    const bob = makeUser('t2_bob', 'Bob');

    const started = await startOrResumeDailyAttempt({
      store,
      caller: bob,
      settings,
    });
    const begin = await checkpointDailyAttempt({
      store,
      caller: bob,
      settings,
      payload: {
        attemptId: started.attempt.attemptId,
        revision: started.attempt.revision,
        state: 'investigating',
        currentRealityIndex: 0,
        realityElapsedSeconds: 0,
        realityRemainingSeconds: 120,
        finalizingRemainingSeconds: 0,
        transitionRemainingSeconds: 0,
        totalInvestigationSeconds: 0,
        paused: false,
        pausedReason: 'none',
        ground: started.attempt.ground,
        facing: started.attempt.facing,
        objects: started.attempt.objects,
        draftsByReality: started.attempt.draftsByReality,
        stableByReality: started.attempt.stableByReality,
        engine: started.attempt.engine,
        deltaEvents: [],
        eventCursor: 0,
      },
    });

    // Pause cleanly for 60s -> timer does not drop
    const paused = await pauseOrResumeDailyAttempt({
      store,
      caller: bob,
      settings,
      attemptId: begin.attempt.attemptId,
      revision: begin.revision,
      paused: true,
      pausedReason: 'menu',
    });
    nowRef.ms += 60_000;
    const afterPauseCheck = await getDailyStatus({
      store,
      caller: bob,
      settings,
    });
    assert.equal(afterPauseCheck.activeAttempt?.realityRemainingSeconds, 120);

    // Unpause, wait 125s -> timer hits 0 and enters 30s finalizing with 25s left
    const unpaused = await pauseOrResumeDailyAttempt({
      store,
      caller: bob,
      settings,
      attemptId: paused.attempt.attemptId,
      revision: afterPauseCheck.activeAttempt!.revision,
      paused: false,
      pausedReason: 'none',
    });
    nowRef.ms += 125_000;
    const midFinalizing = await getDailyStatus({
      store,
      caller: bob,
      settings,
    });
    assert.equal(midFinalizing.activeAttempt?.state, 'finalizing_deductions');
    assert.equal(midFinalizing.activeAttempt?.finalizingRemainingSeconds, 25);

    // Pause attempt during finalizing must NOT pause the 30s finalizing deadline!
    await pauseOrResumeDailyAttempt({
      store,
      caller: bob,
      settings,
      attemptId: unpaused.attempt.attemptId,
      revision: midFinalizing.activeAttempt!.revision,
      paused: true,
      pausedReason: 'report',
    });
    nowRef.ms += 26_000;
    const afterFinalizingDeadline = await getDailyStatus({
      store,
      caller: bob,
      settings,
    });
    assert.equal(afterFinalizingDeadline.activeAttempt?.currentRealityIndex, 1);
    assert.equal(
      afterFinalizingDeadline.activeAttempt?.lockedResults.length,
      1
    );
    assert.equal(
      afterFinalizingDeadline.activeAttempt?.lockedResults[0]?.timedOut,
      true
    );

    // Roll past UTC midnight -> active attempt becomes expired
    nowRef.ms = Date.UTC(2026, 11, 8, 0, 5, 0);
    const expiredStatus = await getDailyStatus({
      store,
      caller: bob,
      settings,
    });
    assert.equal(expiredStatus.hasActiveAttempt, false);
    assert.equal(expiredStatus.todayUtcDate, '2026-12-08');
  });

  void it('rejects historical posts after UTC midnight and enforces production lockout vs dev replay isolation', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 12, 0, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings = makeSettings(nowRef, { enforceDailyLockout: true });
    const carol = makeUser('t2_carol', 'ProEplayz');

    // Old post bound to yesterday
    await store.set(
      'daily:postById:v1:t3_oldpost',
      JSON.stringify({
        challengeId: 'daily-v1-2026-12-06',
        utcDate: '2026-12-06',
        displayNumber: 6,
      })
    );
    const expiredCaller = makeUser('t2_carol', 'ProEplayz', {
      postId: 't3_oldpost',
    });
    const oldPostStatus = await getDailyStatus({
      store,
      caller: expiredCaller,
      settings,
    });
    assert.equal(oldPostStatus.isPostExpired, true);
    assert.equal(oldPostStatus.canPlayOfficial, false);
    await assert.rejects(
      () =>
        startOrResumeDailyAttempt({
          store,
          caller: expiredCaller,
          settings,
        }),
      (err: unknown) =>
        err instanceof DailyServiceError && err.statusCode === 410
    );

    // Play today's official session and abandon it -> locked out when enforceDailyLockout=true
    const started = await startOrResumeDailyAttempt({
      store,
      caller: carol,
      settings,
    });
    await abandonDailyAttempt({
      store,
      caller: carol,
      settings,
      attemptId: started.attempt.attemptId,
    });
    const lockedStatus = await getDailyStatus({
      store,
      caller: carol,
      settings,
    });
    assert.equal(lockedStatus.canPlayOfficial, false);
    assert.equal(lockedStatus.canPlayDevReplay, true);
    assert.equal(lockedStatus.nextMysteryMessage, null);

    // Trusted owner replay remains isolated even with legacy lockout settings
    const devSettings = makeSettings(nowRef, { enforceDailyLockout: false });
    const devStart = await startOrResumeDailyAttempt({
      store,
      caller: carol,
      settings: devSettings,
      requestedMode: 'dev-replay',
    });
    assert.equal(devStart.attempt.mode, 'dev-replay');

    // Complete all 3 realities in dev replay -> must NOT record on official leaderboard/community
    let active = devStart.attempt;
    for (let i = 0; i < 3; i += 1) {
      const sub = await submitDailyReality({
        store,
        caller: carol,
        settings: devSettings,
        request: {
          attemptId: active.attemptId,
          revision: active.revision,
          realityIndex: i,
          timedOut: false,
          realityElapsedSeconds: 5,
          declaredStable: true,
          drafts: [],
          deltaEvents: [],
        },
      });
      if (!sub.completed && sub.attempt) {
        active = sub.attempt;
      }
    }

    const board = await readDailyLeaderboard({
      store,
      challengeId: dailyChallengeIdFromUtcDate('2026-12-07'),
      displayNumber: 7,
      callerUserId: carol.userId,
    });
    assert.equal(board.totalParticipants, 0);
    const comm = await readCommunityStats(
      store,
      dailyChallengeIdFromUtcDate('2026-12-07')
    );
    assert.equal(comm.completions, 0);
  });

  void it('computes server-verified official scores, competition tie ranking, caller rank, consecutive streaks, and community stats', async () => {
    const nowRef = { ms: Date.UTC(2026, 11, 7, 14, 0, 0) };
    const store = new InMemoryRedisStore(() => nowRef.ms);
    const settings = makeSettings(nowRef);

    // Override manifest on day 7 cleanly to baseline-only scenarios so known empty declaredStable -> exact 1000/1000 score deterministically
    const day7Id = dailyChallengeIdFromUtcDate('2026-12-07');
    const man7 = await ensureDailyManifest(store, '2026-12-07', settings);
    const normalOnlyManifest = {
      ...man7.manifest,
      realities: man7.manifest.realities.map((r) => ({
        ...r,
        scenario: {
          ...SCENARIO_NORMAL,
          id: `norm-${r.index}`,
          anomalies: [],
        },
      })),
    };
    await store.set(
      `daily:manifest:v1:${day7Id}`,
      JSON.stringify({ ...man7, manifest: normalOnlyManifest })
    );

    const completeOfficialRun = async (
      user: DailyCallerIdentity,
      declareStableAll: boolean
    ) => {
      const started = await startOrResumeDailyAttempt({
        store,
        caller: user,
        settings,
      });
      let current = started.attempt;
      for (let i = 0; i < 3; i += 1) {
        const res = await submitDailyReality({
          store,
          caller: user,
          settings,
          request: {
            attemptId: current.attemptId,
            revision: current.revision,
            realityIndex: i,
            timedOut: false,
            realityElapsedSeconds: 5 + i,
            declaredStable: declareStableAll,
            drafts: [],
            deltaEvents: [],
          },
        });
        // Idempotent repeat submit of same reality must not corrupt score or double-count
        const retry = await submitDailyReality({
          store,
          caller: user,
          settings,
          request: {
            attemptId: current.attemptId,
            revision: current.revision,
            realityIndex: i,
            timedOut: false,
            realityElapsedSeconds: 5 + i,
            declaredStable: declareStableAll,
            drafts: [],
            deltaEvents: [],
          },
        });
        assert.equal(
          retry.lockedResult.realityIndex,
          res.lockedResult.realityIndex
        );
        if (res.attempt) current = res.attempt;
        if (res.completed) return res;
      }
      throw new Error('Did not complete');
    };

    const p1 = makeUser('u1', 'PlayerOne');
    const p2 = makeUser('u2', 'PlayerTwo');
    const p3 = makeUser('u3', 'PlayerThree');

    const r1 = await completeOfficialRun(p1, true);
    const r2 = await completeOfficialRun(p2, true);
    const r3 = await completeOfficialRun(p3, false);

    assert.equal(
      r1.completedSummary?.provisionalMetrics.provisionalScore,
      1000
    );
    assert.equal(
      r2.completedSummary?.provisionalMetrics.provisionalScore,
      1000
    );
    assert.equal(r3.completedSummary?.provisionalMetrics.provisionalScore, 0);

    const board = await readDailyLeaderboard({
      store,
      challengeId: day7Id,
      displayNumber: 7,
      callerUserId: p3.userId,
    });
    assert.equal(board.totalParticipants, 3);
    assert.equal(board.entries[0]?.rank, 1);
    assert.equal(board.entries[1]?.rank, 1); // Standard competition ranking 1, 1, 3
    assert.equal(board.entries[2]?.rank, 3);
    assert.equal(board.callerEntry?.rank, 3);

    const comm = await readCommunityStats(store, day7Id);
    assert.equal(comm.completions, 3);
    assert.equal(comm.perfectScores, 2);
    assert.equal(comm.averageScore, 667);

    // Consecutive UTC day streak for PlayerOne
    nowRef.ms = Date.UTC(2026, 11, 8, 9, 0, 0);
    await completeOfficialRun(p1, true);
    const statsP1AfterDay8 = await readPersonalStats(store, p1.userId!);
    assert.equal(statsP1AfterDay8.currentStreak, 2);
    assert.equal(statsP1AfterDay8.bestStreak, 2);
    assert.equal(statsP1AfterDay8.totalCompleted, 2);

    // Skip day 9 -> play day 10 -> currentStreak resets to 1 while bestStreak stays 2
    nowRef.ms = Date.UTC(2026, 11, 10, 9, 0, 0);
    await completeOfficialRun(p1, true);
    const statsP1AfterGap = await readPersonalStats(store, p1.userId!);
    assert.equal(statsP1AfterGap.currentStreak, 1);
    assert.equal(statsP1AfterGap.bestStreak, 2);
    assert.equal(statsP1AfterGap.totalCompleted, 3);

    // Ordinary users cannot reset official attempts through the developer action
    await assert.rejects(
      () => resetDeveloperTestAttempt({ store, caller: p1, settings }),
      /Developer replay/
    );
    const afterReset = await getDailyStatus({ store, caller: p1, settings });
    assert.equal(afterReset.canPlayOfficial, false);

    await deleteUserDailyData({
      store,
      userId: p1.userId!,
      challengeIds: [day7Id],
      deletePersonalStats: true,
    });
    const clearedStats = await readPersonalStats(store, p1.userId!);
    assert.equal(clearedStats.totalCompleted, 0);
  });
});
