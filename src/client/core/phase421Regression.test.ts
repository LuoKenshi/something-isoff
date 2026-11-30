import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateHybridReportSync } from './hybridDeductionEvaluator.ts';
import { evaluateRealitySubmission } from './deduction.ts';
import { createSingleAnomalyScenario } from './scenarios.ts';

void test('original A09 and A42 reports and equivalent descriptions require independent evidence', () => {
  for (const [id, deductionId, texts] of [
    [
      'A09',
      'desk:rearranges-unobserved',
      [
        'notebook displaced itself',
        'notebook and mug keep switchingd places',
        'The cup and book swapped positions.',
        'The notebook moved by itself.',
      ],
    ],
    [
      'A42',
      'desk:duplicating-mug',
      [
        'there are 3 duplicate mugs',
        'three identical mugs',
        'extra copies of the mug',
        'another cup appeared',
        'the cup copied itself',
      ],
    ],
  ]) {
    if (
      typeof id !== 'string' ||
      typeof deductionId !== 'string' ||
      !Array.isArray(texts)
    )
      throw new Error('Invalid fixture');
    for (const text of texts) {
      for (const observable of [true, false]) {
        const result = evaluateHybridReportSync({
          objectId: 'desk',
          text,
          evidence: {
            isAnomalousReality: true,
            activeAnomalies: [{ anomalyId: id, deductionId, observable }],
          },
        });
        assert.equal(
          result.outcome,
          observable ? 'full' : 'insufficient_evidence',
          text
        );
      }
      assert.equal(
        evaluateHybridReportSync({
          objectId: 'desk',
          text,
          evidence: { isAnomalousReality: false, activeAnomalies: [] },
        }).outcome,
        'incorrect'
      );
    }
  }
});

void test('meaningful pillow note receives incomplete-observation feedback, vague clothing earns no credit', () => {
  const result = evaluateHybridReportSync({
    objectId: 'bed',
    text: 'a note under the pillow saying Not yet',
    evidence: {
      isAnomalousReality: true,
      activeAnomalies: [
        {
          anomalyId: 'A08',
          deductionId: 'bed:changing-pillow-note',
          observable: true,
        },
      ],
    },
  });
  assert.equal(result.rejectionCategory, 'incomplete_observation');
  assert.match(result.groundedExplanation, /changing message/);
  assert.equal(
    evaluateHybridReportSync({
      objectId: 'wardrobe',
      text: 'strange blueish objects in the wardrope',
      evidence: { isAnomalousReality: false, activeAnomalies: [] },
    }).outcome,
    'too_vague'
  );
});

void test('equivalent original desk discoveries are duplicates with no incorrect-report penalty', () => {
  const scenario = createSingleAnomalyScenario('A09');
  const result = evaluateRealitySubmission({
    realityIndex: 0,
    realityLabel: 'Synthetic regression',
    scenario,
    durationUsedSeconds: 30,
    timedOut: false,
    declaredStable: false,
    drafts: [
      'notebook displaced itself',
      'notebook and mug keep switchingd places',
    ].map((reportText, index) => ({
      id: `d${index}`,
      objectId: 'desk',
      reportText,
      deductionId: '',
      createdAtSeconds: 20,
      updatedAtSeconds: 20,
    })),
    anomalySnapshots: [
      {
        id: 'A09',
        internalName: "Don't Look Away",
        lifecycle: 'observable',
        targetObjectIds: ['desk'],
        primaryObjectId: 'desk',
        elapsedActiveSeconds: 10,
        interactionCount: 1,
        symptomVisible: true,
        debugDetail: 'Synthetic observable evidence',
      },
    ],
  });
  assert.equal(result.correctDeductionCount, 1);
  assert.equal(result.incorrectCount, 0);
  assert.equal(
    result.lockedDeductions.filter((d) => d.status === 'duplicate').length,
    1
  );
});
