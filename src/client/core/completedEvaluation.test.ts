import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvestigationSessionManager } from './sessionManager.ts';
import { SESSION_STANDARD_THREE } from './sessionManifests.ts';
import { createSingleAnomalyScenario } from './scenarios.ts';
import { AnomalyEngine } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import type { AiEvaluationProvider } from './naturalLanguageTypes.ts';

void test('completed hybrid checks retain locked evidence, never run during play, retry failures without penalties and cache successes', async () => {
  const scenario = createSingleAnomalyScenario('A10');
  const manager = new InvestigationSessionManager({
    ...SESSION_STANDARD_THREE,
    realities: [
      {
        index: 0,
        label: 'Synthetic evidence test',
        scenario,
        durationSeconds: 150,
      },
    ],
  });
  const engine = new AnomalyEngine(BEDROOM_ROOM);
  engine.loadScenario(scenario);
  let calls = 0;
  let fail = true;
  const provider: AiEvaluationProvider = {
    providerId: 'test',
    isAvailable: () => true,
    evaluateAmbiguousReport: async () => {
      calls++;
      if (fail) throw new Error('offline');
      return {
        candidateAnomalyId: 'A10',
        candidateDeductionId: 'chair:relocates-unobserved',
        semanticStatus: 'matched',
        contradiction: false,
        confidence: 0.95,
        briefExplanation: '',
      };
    },
  };
  manager.startSession();
  manager.finishOrientation();
  manager.addDraftDeduction({
    objectId: 'room',
    reportText: 'It moved to a different corner when I looked away.',
  });
  assert.equal(await manager.evaluateCompletedSession(provider), null);
  assert.equal(calls, 0);
  manager.submitCurrentReality(engine);
  const pending = await manager.evaluateCompletedSession(provider);
  assert.equal(pending?.provisionalMetrics.pendingTechnicalEvaluations, 1);
  assert.equal(pending?.provisionalMetrics.incorrectDeductions, 0);
  fail = false;
  const resolved = await manager.evaluateCompletedSession(provider);
  assert.equal(resolved?.provisionalMetrics.pendingTechnicalEvaluations, 0);
  assert.equal(
    resolved?.realityResults[0]?.lockedDeductions[0]?.status,
    'insufficient-evidence'
  );
  assert.equal(calls, 2);
  await manager.evaluateCompletedSession(provider);
  assert.equal(calls, 2);
});

void test('reset discards a late AI reply from the previous session', async () => {
  const manager = new InvestigationSessionManager({
    ...SESSION_STANDARD_THREE,
    realities: SESSION_STANDARD_THREE.realities.slice(0, 1),
  });
  manager.startSession();
  manager.finishOrientation();
  manager.addDraftDeduction({
    objectId: 'room',
    reportText: 'It moved to a different corner when I looked away.',
  });
  manager.submitCurrentReality();
  let release: () => void = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = manager.evaluateCompletedSession({
    providerId: 'test',
    isAvailable: () => true,
    evaluateAmbiguousReport: async () => {
      await wait;
      return {
        candidateAnomalyId: null,
        candidateDeductionId: null,
        semanticStatus: 'no_supported_match',
        contradiction: false,
        confidence: 0.9,
        briefExplanation: '',
      };
    },
  });
  manager.reset();
  release();
  assert.equal(await request, null);
  assert.equal(manager.getFinalSummary(), null);
  assert.equal(manager.getState(), 'ready');
});
