import assert from 'node:assert/strict';
import { it } from 'node:test';
import { InMemoryRedisStore } from './redisStore.ts';
import {
  ensureDailyManifest,
  startOrResumeDailyAttempt,
  resetDeveloperTestAttempt,
  abandonDailyAttempt,
  getDailyStatus,
  type DailyServiceSettings,
} from './dailyService.ts';

const settings: DailyServiceSettings = {
  enforceDailyLockout: false,
  developerTestingUsers: ['Mallory'],
  dailyEpochUtc: '2026-12-01',
  nowProvider: () => Date.UTC(2026, 11, 9, 12),
};
void it('release policy denies ordinary and moderator replay even with stale false settings and tester lists', async () => {
  const store = new InMemoryRedisStore();
  for (const isModerator of [false, true]) {
    const caller = {
      userId: `t2_user${isModerator}`,
      username: 'Mallory',
      isModerator,
    };
    await assert.rejects(
      () =>
        startOrResumeDailyAttempt({
          store,
          settings,
          caller,
          requestedMode: 'dev-replay',
        }),
      /Developer replay/
    );
    await assert.rejects(
      () => resetDeveloperTestAttempt({ store, settings, caller }),
      /Developer replay/
    );
    const started = await startOrResumeDailyAttempt({
      store,
      settings,
      caller,
      requestedMode: 'official',
    });
    await abandonDailyAttempt({
      store,
      settings,
      caller,
      attemptId: started.attempt.attemptId,
    });
    await assert.rejects(
      () =>
        startOrResumeDailyAttempt({
          store,
          settings,
          caller,
          requestedMode: 'official',
        }),
      /Next mystery/
    );
    const status = await getDailyStatus({ store, settings, caller });
    assert.equal(status.lockoutEnforced, true);
    assert.equal(status.canPlayDevReplay, false);
  }
});
void it('owner replay has fresh persisted manifests, resets only replay, and never advances the published deck', async () => {
  const store = new InMemoryRedisStore();
  const caller = {
    userId: 't2_owner',
    username: 'ProEplayz',
    isModerator: false,
  };
  await ensureDailyManifest(store, '2026-12-09', settings);
  const before = await store.get('daily:rotation:v1');
  const first = await startOrResumeDailyAttempt({
    store,
    settings,
    caller,
    requestedMode: 'dev-replay',
  });
  const resumed = await startOrResumeDailyAttempt({
    store,
    settings,
    caller,
    requestedMode: 'dev-replay',
  });
  assert.deepEqual(first.attempt.manifest, resumed.attempt.manifest);
  await resetDeveloperTestAttempt({ store, settings, caller });
  const second = await startOrResumeDailyAttempt({
    store,
    settings,
    caller,
    requestedMode: 'dev-replay',
  });
  assert.notEqual(first.attempt.manifest.seed, second.attempt.manifest.seed);
  assert.equal(await store.get('daily:rotation:v1'), before);
  assert.equal(
    await store.get('daily:official:v1:daily-v1-2026-12-09:t2_owner'),
    undefined
  );
});
void it('concurrent publishers advance one persistent deck once, preserve published versions and isolate stores', async () => {
  const store = new InMemoryRedisStore();
  const outcomes = await Promise.all(
    Array.from({ length: 4 }, () =>
      ensureDailyManifest(store, '2026-12-09', settings)
    )
  );
  for (const outcome of outcomes) assert.deepEqual(outcome, outcomes[0]);
  const before = await store.get('daily:rotation:v1');
  await ensureDailyManifest(store, '2026-12-09', settings);
  assert.equal(await store.get('daily:rotation:v1'), before);
  await ensureDailyManifest(store, '2026-12-10', settings);
  assert.notEqual(await store.get('daily:rotation:v1'), before);
  assert.deepEqual(
    await ensureDailyManifest(store, '2026-12-09', settings),
    outcomes[0]
  );
  const other = new InMemoryRedisStore();
  assert.equal(await other.get('daily:rotation:v1'), undefined);
  assert.deepEqual(
    await ensureDailyManifest(other, '2026-12-09', settings),
    outcomes[0]
  );
});
