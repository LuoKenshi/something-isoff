import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateHybridReportSync } from './hybridDeductionEvaluator.ts';
for (const [id, text] of Object.entries({
  A23: 'The lamp is refusing to turn off',
  A43: 'The chair is rotating, facing wherever I am',
  A10: 'The chair is keeps displacing itself',
  A40: 'The notes in the book are changing and saying strange things',
})) {
  void test('written subject and observation gates for ' + id, () => {
    for (const observable of [false, true]) {
      const result = evaluateHybridReportSync({
        objectId: 'door',
        text,
        evidence: {
          isAnomalousReality: true,
          activeAnomalies: [
            { anomalyId: id, deductionId: 'fixture', active: true, observable },
          ],
        },
      });
      assert.equal(result.matchedAnomalyId, id);
      assert.equal(
        result.outcome,
        observable ? 'full' : 'insufficient_evidence'
      );
    }
    assert.equal(
      evaluateHybridReportSync({
        objectId: 'door',
        text,
        evidence: { isAnomalousReality: false, activeAnomalies: [] },
      }).outcome,
      'incorrect'
    );
  });
}
