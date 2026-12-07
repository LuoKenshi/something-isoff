import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KNOWLEDGE_BY_ANOMALY_ID } from '../../shared/evaluation/anomalyKnowledgeBase.ts';
import {
  evaluateHybridReportAsync,
  evaluateHybridReportSync,
} from '../../shared/evaluation/hybridDeductionEvaluator.ts';

const humanReports = [
  ['desk', 'A41', 'the mug is tilted and no coffee is pouring out', 'full'],
  [
    'wardrobe',
    'A05',
    'As i keep opening the wardrobe, i keep seeing duplicate frames smaller and smaller',
    'full',
  ],
  ['desk', 'A39', 'The book is stuck on 2 pages', 'full'],
  ['door', 'A29', 'nighttime with a lake outside', 'full'],
  [
    'lamp',
    'A24',
    'The lamp illuminates a part of the room floor across the room',
    'full',
  ],
  ['clock', 'A22', 'Time is frozen', 'incomplete_observation'],
  ['lamp', 'A23', 'The lamp is refusing to turn off', 'full'],
  ['chair', 'A43', 'The chair is rotating, facing wherever I am', 'full'],
  ['chair', 'A10', 'The chair is keeps displacing itself', 'full'],
  [
    'desk',
    'A40',
    'The notes in the book are changing and saying strange things',
    'full',
  ],
  ['desk', 'A42', 'there are 3 duplicate mugs', 'full'],
  ['desk', 'A09', 'notebook and mug keep switchingd places', 'full'],
  [
    'wardrobe',
    'A05',
    'there are mini duplicates of the wardrope inside the wadrope',
    'full',
  ],
  ['wardrobe', 'A12', 'it closed on its own', 'partial_compound'],
  ['television', 'A03', 'its showing a room with another entinty', 'full'],
  [
    'lamp',
    'A04',
    'the shadow of an object is facing the direction of the lamp',
    'full',
  ],
] as const;

function report(
  objectId: string,
  id: string,
  text: string,
  state: 'seen' | 'hidden' | 'absent' = 'seen'
) {
  const rule = KNOWLEDGE_BY_ANOMALY_ID.get(id)?.matchRules[0];
  assert.ok(rule);
  const activeAnomalies =
    state === 'absent'
      ? []
      : [
          {
            anomalyId: id,
            deductionId: rule.canonicalDeductionId,
            observable: state === 'seen',
          },
        ];
  return {
    objectId,
    text,
    evidence: { isAnomalousReality: !!activeAnomalies.length, activeAnomalies },
  };
}

await test('verbatim human observations retain their meaning independently of the reality answer key', async () => {
  for (const [subject, id, text, expected] of humanReports) {
    for (const state of ['seen', 'hidden', 'absent'] as const) {
      const input = report(subject, id, text, state);
      const result = evaluateHybridReportSync(input);
      const asyncResult = await evaluateHybridReportAsync(input);
      assert.equal(asyncResult.outcome, result.outcome, text);
      assert.equal(
        asyncResult.groundedExplanation,
        result.groundedExplanation,
        text
      );
      assert.equal(
        result.rejectionCategory ?? result.outcome,
        expected === 'incomplete_observation'
          ? expected
          : state === 'absent'
            ? 'not_in_reality'
            : state === 'hidden'
              ? 'insufficient_evidence'
              : expected,
        text
      );
      if (state === 'seen' && expected !== 'incomplete_observation')
        assert.equal(result.matchedAnomalyId, id, text);
    }
  }
});

await test('spatial and temporal relations, implicit subjects and negated findings', () => {
  for (const [obj, id, text, expected] of [
    ['lamp', 'A24', 'The lamp lights up the other end of the room', 'full'],
    ['lamp', 'A24', 'The light is nowhere near the lamp', 'full'],
    ['lamp', 'A24', "It's illuminating the floor on the opposite side", 'full'],
    ['lamp', 'A24', 'The glow is far away from its source', 'full'],
    [
      'lamp',
      'A24',
      'The lamp shines across the room instead of underneath itself',
      'full',
    ],
    ['lamp', 'A24', 'the glow is on the other side', 'full'],
    ['door', 'A29', "there's water outside", 'full'],
    ['desk', 'A40', 'the book keeps changing what it says', 'full'],
    ['clock', 'A22', "it's stopped", 'incomplete_observation'],
    [
      'clock',
      'A22',
      'The clock stopped, then started again',
      'incomplete_observation',
    ],
    ['clock', 'A22', 'Time freezes whenever I watch the clock', 'full'],
    ['lamp', 'A23', "The lamp is switched off but it's still glowing", 'full'],
    ['mirror', 'A01', "My reflection isn't moving when I move", 'full'],
    [
      'chair',
      'A44',
      'The chair is floating and its legs are firmly touching the floor at the same moment',
      'contradicted',
    ],
    [
      'clock',
      'A02',
      'Later the clock was simultaneously running backwards and forwards',
      'contradicted',
    ],
    ['television', 'A18', "the bed isn't on the screen", 'full'],
  ] as const) {
    const result = evaluateHybridReportSync(report(obj, id, text));
    assert.equal(result.rejectionCategory ?? result.outcome, expected, text);
  }
  for (const [obj, id, text] of [
    ['lamp', 'A24', 'the lamp was carried to the opposite side'],
    ['door', 'A06', 'The door is on the far wall of the room'],
    ['lamp', 'A24', 'the light is not across the room'],
    ['door', 'A29', 'there is no lake outside'],
    ['door', 'A29', 'I saw a poster of the ocean outside'],
    ['window', 'A29', 'there is a lake outside'],
    ['desk', 'A40', 'I am changing pages in the book'],
    ['clock', 'A22', 'The clock stopped only when I looked away'],
  ] as const) {
    const result = evaluateHybridReportSync(report(obj, id, text));
    assert.ok(
      !['full', 'partial_compound', 'contradicted'].includes(result.outcome),
      text
    );
  }
});

void test('player-actor negation, cross-clause frames, SymSpell protection, and contradictions', () => {
  const positives: readonly (readonly [string, string, string])[] = [
    ['mirror', 'A01', 'I never waved but the person reflected waved at me.'],
    [
      'mirror',
      'A01',
      'My mirrored self took a step while I stood completely still.',
    ],
    ['clock', 'A22', 'watching the clock stops it looking away starts it'],
    [
      'clock',
      'A22',
      'It refuses to tick while I stare but advances when I glance away.',
    ],
    [
      'clock',
      'A22',
      'look at the dial and it quits ticking till I turn my back',
    ],
    [
      'television',
      'A19',
      'Its off switch says off while it keeps broadcasting.',
    ],
    ['television', 'A19', 'after i switched the tv off it kept broadcasting'],
    [
      'desk',
      'A40',
      'The printed words rewrite themselves while this page is still open.',
    ],
    [
      'desk',
      'A40',
      'the notebook on the desk rewrites its words while i watch',
    ],
    [
      'desk',
      'A41',
      'the mug on the desk is tilted sideways without spilling any coffee',
    ],
    ['window', 'A32', 'One pane shows rain while its neighbour has sunshine.'],
  ];
  for (const [obj, id, text] of positives) {
    const result = evaluateHybridReportSync(report(obj, id, text));
    assert.equal(result.outcome, 'full', text);
    assert.equal(result.matchedAnomalyId, id, text);
  }

  const negatives: readonly (readonly [string, string, string])[] = [
    ['mirror', 'A01', 'It took off after I did, a beat behind'],
    ['wardrobe', 'A27', 'I wore a different shirt'],
    ['window', 'A47', 'one moon seen through two panes'],
    ['wardrobe', 'A05', 'Just a little box in the cupboard'],
    ['wardrobe', 'A26', 'bottle of water inside'],
  ];
  for (const [obj, id, text] of negatives) {
    const result = evaluateHybridReportSync(report(obj, id, text));
    assert.notEqual(result.outcome, 'full', text);
  }

  const contradictions: readonly (readonly [string, string, string])[] = [
    ['desk', 'A42', 'The mug has duplicated but it has not duplicated.'],
    [
      'mirror',
      'A14',
      'My reflection is missing and my reflection is clearly present.',
    ],
    [
      'window',
      'A47',
      'There are two moons outside and there is only a single moon.',
    ],
  ];
  for (const [obj, id, text] of contradictions) {
    const result = evaluateHybridReportSync(report(obj, id, text));
    assert.equal(result.outcome, 'contradicted', text);
  }

  const hiddenHanging = evaluateHybridReportSync(
    report(
      'wardrobe',
      'A28',
      'clothes hanging in the air with no hangers',
      'hidden'
    )
  );
  assert.equal(hiddenHanging.outcome, 'insufficient_evidence');
});
