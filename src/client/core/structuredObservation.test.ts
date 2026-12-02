import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeObservation } from '../../shared/evaluation/structuredObservation.ts';
import { evaluateHybridReportSync } from '../../shared/evaluation/hybridDeductionEvaluator.ts';
import { KNOWLEDGE_BY_ANOMALY_ID } from '../../shared/evaluation/anomalyKnowledgeBase.ts';

await test('structured grammar preserves subjects, exchange, absent player involvement and quantities', () => {
  const observation = analyzeObservation(
    'the notebook and cup traded spots without me touching them',
    'desk'
  );
  const clause = observation.clauses[0];
  assert.ok(clause?.objects.includes('notebook'));
  assert.ok(clause?.objects.includes('mug'));
  assert.ok(clause?.actions.some((action) => action.kind === 'exchange'));
  assert.equal(clause?.playerInvolvement, 'absent');
  assert.equal(
    analyzeObservation('there are three duplicate mugs', 'desk').clauses[0]
      ?.quantity,
    3
  );
});

await test('linguistic readings stay independently gated by reality and observation', () => {
  const cases = [
    [
      'A09',
      'desk',
      'The notebook and cup traded spots without me touching them.',
    ],
    ['A42', 'desk', 'There are three duplicate mugs.'],
    ['A43', 'chair', 'It keeps facing me.'],
    [
      'A30',
      'door',
      'The doorway shows my bedroom but the furniture is rearranged.',
    ],
    ['A40', 'desk', 'The words change while the notebook is still open.'],
  ];
  for (const [anomalyId, objectId, text] of cases) {
    assert.ok(anomalyId && objectId && text);
    const deductionId =
      KNOWLEDGE_BY_ANOMALY_ID.get(anomalyId)?.matchRules[0]
        ?.canonicalDeductionId;
    assert.ok(deductionId);
    for (const present of [true, false])
      for (const observable of [true, false]) {
        const result = evaluateHybridReportSync({
          objectId,
          text,
          evidence: {
            isAnomalousReality: present,
            activeAnomalies: present
              ? [{ anomalyId, deductionId, observable }]
              : [],
          },
        });
        assert.equal(result.outcome === 'full', present && observable, text);
      }
  }
  for (const [anomalyId, objectId, text] of [
    ['A10', 'chair', 'I moved the chair.'],
    ['A13', 'mirror', 'My reflection is not missing.'],
    ['A44', 'chair', 'The chair never floats.'],
    ['A30', 'door', 'The door is weird.'],
    ['A42', 'desk', 'I copied the words into my notebook.'],
  ]) {
    assert.ok(anomalyId && objectId && text);
    const deductionId =
      KNOWLEDGE_BY_ANOMALY_ID.get(anomalyId)?.matchRules[0]
        ?.canonicalDeductionId;
    assert.ok(deductionId);
    const result = evaluateHybridReportSync({
      objectId,
      text,
      evidence: {
        isAnomalousReality: true,
        activeAnomalies: [{ anomalyId, deductionId, observable: true }],
      },
    });
    assert.notEqual(result.outcome, 'full', text);
    assert.notEqual(result.outcome, 'partial_compound', text);
  }
});
