import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvestigationSessionManager } from './sessionManager.ts';
import { SESSION_STANDARD_THREE } from './sessionManifests.ts';
import {
  MAX_REPORTS_PER_REALITY,
  MAX_ANOMALIES_PER_REALITY,
} from '../../shared/challenge.ts';
import { generateCompatibleScenario } from './scenarioGenerator.ts';
import { validateScenarioManifest } from './scenarios.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';

await test('nested report navigation retains pause; finalization ignores every pause reason', () => {
  const manager = new InvestigationSessionManager(SESSION_STANDARD_THREE);
  manager.startSession();
  manager.setMenuPaused(true);
  manager.tick(100);
  assert.equal(manager.getState(), 'orientation');
  assert.equal(
    manager.addDraftDeduction({
      objectId: 'room',
      reportText: 'Preparation observation.',
    }).ok,
    false
  );
  manager.setMenuPaused(false);
  manager.finishOrientation();
  manager.setMenuPaused(true);
  manager.openReview();
  manager.setReportWriting(true);
  const before = manager.getSnapshot().realityRemainingSeconds;
  manager.tick(10);
  manager.setReportWriting(false);
  manager.tick(10);
  assert.equal(manager.getSnapshot().realityRemainingSeconds, before);
  manager.setMenuPaused(false);
  manager.closeReview();
  manager.tick(0.1);
  assert.equal(
    manager.getSnapshot().realityRemainingSeconds,
    (before ?? 0) - 0.1
  );
  manager.enterFinalizingPhase(undefined, []);
  manager.setMenuPaused(true);
  manager.setReportWriting(true);
  manager.setPaused(true);
  manager.tick(4);
  assert.equal(manager.getSnapshot().finalizingRemainingSeconds, 26);
  assert.equal(manager.isExplorationFrozen(), true);
  manager.tick(26);
  assert.notEqual(manager.getState(), 'finalizing_deductions');
  manager.reset();
  assert.equal(manager.getSnapshot().paused, false);
});

await test('seven report slots are independent of the five anomaly ceiling', () => {
  assert.equal(MAX_REPORTS_PER_REALITY, 7);
  assert.equal(MAX_ANOMALIES_PER_REALITY, 5);
  const manager = new InvestigationSessionManager(SESSION_STANDARD_THREE);
  manager.startSession();
  manager.finishOrientation();
  for (let i = 0; i < 7; i++)
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'room',
        reportText: `Observation number ${i}.`,
      }).ok,
      true
    );
  assert.equal(
    manager.addDraftDeduction({
      objectId: 'room',
      reportText: 'An eighth observation.',
    }).ok,
    false
  );
  assert.equal(manager.getDraftsForCurrentReality().length, 7);
  for (const count of [4, 5]) {
    const scenario = generateCompatibleScenario({
      id: `capacity-${count}`,
      label: 'Capacity',
      seed: `capacity-${count}`,
      targetCount: count,
    });
    assert.equal(scenario.anomalies.length, count);
    assert.equal(validateScenarioManifest(scenario, BEDROOM_ROOM).valid, true);
  }
});
