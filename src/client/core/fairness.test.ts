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
import { evaluateReportSemantics } from './semanticEvaluator.ts';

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
    assert.equal(manager.getSnapshot().realityRemainingSeconds, 120);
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

void test('room camera baseline tracks player and ordinary states while A18 omits only its configured furniture', () => {
  const engine = new AnomalyEngine(BEDROOM_ROOM);
  const scenario = createSingleAnomalyScenario('A18');
  const ctx = {
    dt: 0.1,
    playerGround: { x: 300, y: 400 },
    playerFacing: 's',
    playerIsMoving: false,
    activeInspectionObjectId: null,
    lampIsOn: true,
    wardrobeIsOpen: false,
    doorIsOpen: false,
    pillowLifted: false,
    tvIsOn: true,
    tvChannel: 'room',
  } satisfies Parameters<AnomalyEngine['update']>[0];
  engine.loadScenario(normalReality(scenario));
  const before = engine.update(ctx);
  const moved = engine.update({
    ...ctx,
    playerGround: { x: 600, y: 500 },
    lampIsOn: false,
    wardrobeIsOpen: true,
  });
  assert.notEqual(
    before.tvRoomSnapshot?.playerX,
    moved.tvRoomSnapshot?.playerX
  );
  assert.equal(moved.tvRoomSnapshot?.lampOn, false);
  assert.equal(moved.tvRoomSnapshot?.wardrobeOpen, true);
  assert.equal(moved.tvFeedOverride, undefined);
  assert.deepEqual(engine.getSnapshots(), []);
  engine.loadScenario(scenario);
  const anomalous = engine.update(ctx);
  assert.equal(anomalous.tvFeedOverride, 'missing-furniture');
  assert.ok(
    ['bed', 'wardrobe', 'desk'].includes(anomalous.tvMissingFurnitureId ?? '')
  );
  assert.deepEqual(anomalous.tvRoomSnapshot, before.tvRoomSnapshot);
  assert.equal(
    engine.update({ ...ctx, tvChannel: 'weather' }).tvFeedOverride,
    undefined
  );
});

void test('power actions are observations, not automatically vague because they contain the word off', () => {
  for (const text of [
    'I switched the television off and something unexpected happened to the image',
    'Turning off the lamp left an unexplained luminous halo',
  ]) {
    assert.equal(
      evaluateReportSemantics({
        objectId: text.includes('lamp') ? 'lamp' : 'television',
        text,
      }).result.status === 'too_vague',
      false
    );
  }
  assert.equal(
    evaluateReportSemantics({ objectId: 'lamp', text: 'The lamp seems off' })
      .result.status,
    'too_vague'
  );
});
