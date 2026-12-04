import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailyId } from '../../shared/daily.ts';
import { InvestigationSessionManager } from './sessionManager.ts';
import { createRandomStandardSession } from './sessionManifests.ts';

void test('a UTC day fixes all three realities across players and replays', () => {
  const before = dailyId(new Date('2026-12-04T23:59:59Z'));
  const after = dailyId(new Date('2026-12-05T00:00:00Z'));
  const first = createRandomStandardSession(before);
  assert.deepEqual(first, createRandomStandardSession(before));
  assert.notEqual(first.seed, createRandomStandardSession(after).seed);
  assert.equal(first.realities.length, 3);
});

void test('resume preserves locked results, current reports, remaining time and finalization', () => {
  const manifest = createRandomStandardSession('daily-v1-2026-12-04');
  let live = new InvestigationSessionManager(manifest);
  live.startSession();
  const reopen = () => {
    const expected = live.getSnapshot();
    const checkpoint = structuredClone(live.checkpoint());
    live = new InvestigationSessionManager(manifest);
    live.resume(checkpoint);
    assert.deepEqual(live.getSnapshot(), expected);
    assert.deepEqual(live.checkpoint(), checkpoint);
  };
  reopen();
  live.finishOrientation();
  live.tick(0.1);
  live.setStableDeclaration(true, false);
  live.submitCurrentReality();
  reopen();
  for (let i = 0; i < 20; i++) live.tick(0.1);
  assert.equal(live.getSnapshot().currentRealityIndex, 1);
  assert.equal(live.getLockedResults().length, 1);
  live.finishOrientation();
  live.addDraftDeduction({
    objectId: 'chair',
    reportText: 'The chair turned to face me',
    deductionId: '',
  });
  reopen();
  assert.equal(live.getDraftsForCurrentReality().length, 1);
  live.enterFinalizingPhase();
  reopen();
  live.tick(40);
  assert.equal(live.getLockedResults().length, 2);
});
