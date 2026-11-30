import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnomalyEngine } from './anomalyEngine.ts';
import { DEFAULT_ANOMALY_REGISTRY } from './anomalyDefinitions.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { SessionObjectStateStore } from './objectState.ts';
import { normalReality } from './realityBaseline.ts';
import { createSingleAnomalyScenario } from './scenarios.ts';
import { SESSION_STANDARD_THREE } from './sessionManifests.ts';
import { InvestigationSessionManager } from './sessionManager.ts';

void test('all three realities prepare indefinitely, preserve their baseline, and lock prior reports', () => {
  const engine = new AnomalyEngine(BEDROOM_ROOM);
  const manager = new InvestigationSessionManager(
    { ...SESSION_STANDARD_THREE, transitionDurationSeconds: 0 },
    undefined,
    {
      onLoadScenario: (scenario) => engine.loadScenario(scenario),
    }
  );
  manager.startSession();
  for (let reality = 0; reality < 3; reality++) {
    assert.equal(manager.getState(), 'orientation');
    assert.equal(manager.getSnapshot().currentRealityIndex, reality);
    assert.deepEqual(engine.getSnapshots(), []);
    const baseline = manager.getSnapshot().currentScenario;
    for (let i = 0; i < 10000; i++) manager.tick(0.1, engine);
    assert.equal(manager.getState(), 'orientation');
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'chair',
        reportText: 'chair floats',
      }).ok,
      false
    );
    assert.equal(manager.finishOrientation().ok, true);
    assert.equal(manager.finishOrientation().ok, false);
    assert.equal(manager.getSnapshot().currentScenario.seed, baseline.seed);
    assert.equal(manager.getSnapshot().realityRemainingSeconds, 150);
    manager.setStableDeclaration(true);
    manager.submitCurrentReality(engine);
    assert.equal(manager.getLockedResults().length, reality + 1);
  }
  assert.equal(manager.getState(), 'completed');
});

void test('writing freezes exact time, overlaps visibility safely, and never pauses finalisation', () => {
  const manager = new InvestigationSessionManager();
  manager.startSession();
  manager.finishOrientation();
  manager.tick(0.05);
  const remaining = manager.getSnapshot().realityRemainingSeconds;
  for (let i = 0; i < 5; i++) {
    manager.setReportWriting(true);
    manager.tick(0.1);
    assert.equal(manager.isExplorationFrozen(), true);
    assert.equal(manager.getSnapshot().realityRemainingSeconds, remaining);
    manager.setPaused(true);
    manager.setReportWriting(false);
    manager.tick(0.1);
    assert.equal(manager.getSnapshot().realityRemainingSeconds, remaining);
    manager.setPaused(false);
  }
  manager.openReview();
  manager.tick(0.1);
  assert.equal(
    manager.getSnapshot().realityRemainingSeconds,
    (remaining ?? 0) - 0.1
  );
  manager.enterFinalizingPhase();
  manager.setReportWriting(true);
  manager.tick(0.1);
  assert.equal(manager.getSnapshot().finalizingRemainingSeconds, 29.9);
  for (let i = 0; i < 310; i++) manager.tick(0.1);
  assert.equal(manager.getLockedResults().length, 1);
});

void test('all 48 preparation scenarios have no anomaly instances; ordinary state survives counter clearing', () => {
  for (const def of DEFAULT_ANOMALY_REGISTRY.getAll()) {
    const scenario = createSingleAnomalyScenario(def.id);
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(normalReality(scenario));
    assert.deepEqual(engine.getSnapshots(), []);
    engine.notifyObjectAction('wardrobe', 'primary', true, true, 'player');
    assert.deepEqual(engine.getSnapshots(), []);
    engine.loadScenario(scenario);
    assert.equal(engine.getSnapshots()[0]?.id, def.id);
  }
  const store = new SessionObjectStateStore(BEDROOM_ROOM);
  store.setState('wardrobe', {
    ...store.getState('wardrobe'),
    isOpen: true,
    interactionCount: 7,
  });
  store.clearInteractionCounters();
  assert.equal(store.getState('wardrobe').isOpen, true);
  assert.equal(store.getState('wardrobe').interactionCount, 0);
});
