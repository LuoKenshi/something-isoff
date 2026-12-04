import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getDeskNotebookSpread } from './deskNotebook.ts';
import { AnomalyEngine, type AnomalyTickContext } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { createSingleAnomalyScenario, SCENARIO_NORMAL } from './scenarios.ts';
import { generateCompatibleScenario } from './scenarioGenerator.ts';
import { ANOMALY_KNOWLEDGE_BASE } from './anomalyKnowledgeBase.ts';
import {
  aggregateSessionEvaluation,
  evaluateRealitySubmission,
} from './deduction.ts';

function tick(open: boolean, inspecting = true): AnomalyTickContext {
  return {
    dt: 0.1,
    playerGround: { x: 458, y: 416 },
    playerFacing: 's',
    playerIsMoving: false,
    activeInspectionObjectId: inspecting ? 'desk' : null,
    lampIsOn: true,
    wardrobeIsOpen: false,
    doorIsOpen: false,
    pillowLifted: false,
    tvIsOn: false,
    tvChannel: 'weather',
    deskNotebookOpen: open,
  };
}

await test('ordinary pages differ, endless pages repeat after turning, rewriting requires watching the open book', () => {
  const first = getDeskNotebookSpread(1);
  const next = getDeskNotebookSpread(2);
  assert.notEqual(first.left, next.left);
  assert.notEqual(first.right, next.right);
  const repeating = getDeskNotebookSpread(2, { deskEndlessPageActive: true });
  assert.equal(first.left, repeating.left);
  assert.equal(first.right, repeating.right);
  assert.equal(repeating.leftNumber, first.leftNumber);
  assert.deepEqual(getDeskNotebookSpread(999), getDeskNotebookSpread(3));
  const engine = new AnomalyEngine(BEDROOM_ROOM);
  engine.loadScenario(createSingleAnomalyScenario('A40'));
  engine.notifyObjectAction('desk', 'inspect_notebook', false, false);
  for (let i = 0; i < 50; i++) engine.update(tick(false));
  assert.equal(engine.getInstance('A40')?.symptomVisible, false);
  for (let i = 0; i < 25; i++) engine.update(tick(true, false));
  assert.equal(engine.getInstance('A40')?.symptomVisible, false);
  for (let i = 0; i < 25; i++) engine.update(tick(true));
  assert.equal(engine.getInstance('A40')?.symptomVisible, true);
  engine.loadScenario(SCENARIO_NORMAL);
  assert.equal(engine.update(tick(true)).deskRewritingText, undefined);
  assert.deepEqual(getDeskNotebookSpread(1), first);
});

await test('four/five anomaly realities retain score-v2, seven report capacity and 21-report session review', () => {
  for (const count of [4, 5]) {
    const scenario = generateCompatibleScenario({
      id: `capacity-${count}`,
      label: 'Capacity',
      seed: `capacity-${count}`,
      targetCount: count,
    });
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(scenario);
    const snapshots = engine
      .getSnapshots()
      .map((s) => ({ ...s, symptomVisible: true }));
    const drafts = snapshots.map((s, index) => {
      const kb = ANOMALY_KNOWLEDGE_BASE.find((k) => k.anomalyId === s.id);
      assert.ok(kb);
      return {
        id: `draft-${index}`,
        objectId: kb.primaryObjectIds[0] ?? 'room',
        reportText: kb.positiveExamples[0] ?? '',
        deductionId: '',
        createdAtSeconds: 1,
        updatedAtSeconds: 1,
      };
    });
    const first = drafts[0];
    assert.ok(first);
    drafts.push({ ...first, id: 'duplicate' });
    while (drafts.length < 7)
      drafts.push({
        id: `wrong-${drafts.length}`,
        objectId: 'room',
        reportText: `Something feels weird ${drafts.length}.`,
        deductionId: '',
        createdAtSeconds: 1,
        updatedAtSeconds: 1,
      });
    const input = {
      realityIndex: 0,
      realityLabel: 'Capacity',
      scenario,
      durationUsedSeconds: 120,
      timedOut: false,
      declaredStable: false,
      drafts,
      anomalySnapshots: snapshots,
    };
    const result = evaluateRealitySubmission(input);
    assert.equal(result.lockedDeductions.length, 7);
    assert.equal(result.discoveredCount, count);
    assert.equal(result.missedCount, 0);
    assert.equal(
      result.lockedDeductions.filter((d) => d.suppressedDuplicateCredit).length,
      1
    );
    const summary = aggregateSessionEvaluation({
      sessionId: 'capacity',
      sessionLabel: 'Capacity',
      mode: 'standard',
      status: 'completed',
      totalRealities: 3,
      totalInvestigationSeconds: 360,
      realityResults: [
        result,
        { ...result, realityIndex: 1, realityNumber: 2 },
        { ...result, realityIndex: 2, realityNumber: 3 },
      ],
    });
    assert.equal(
      summary.realityResults.reduce((n, r) => n + r.lockedDeductions.length, 0),
      21
    );
    assert.equal(summary.provisionalMetrics.scoringVersion, 'score-v2');
    assert.equal(
      summary.provisionalMetrics.rawPoints,
      (count * 100 - (6 - count) * 20) * 3
    );
    assert.ok(summary.provisionalMetrics.provisionalScore <= 1000);
    const empty = evaluateRealitySubmission({ ...input, drafts: [] });
    assert.equal(empty.missedCount, count);
    assert.equal(empty.assessmentKind, 'none');
  }
});
