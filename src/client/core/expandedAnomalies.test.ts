import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateHybridReportSync,
  type RealityEvidenceSnapshot,
} from './hybridDeductionEvaluator.ts';

function makeEvidence(
  anomalyId: string,
  deductionId: string,
  observable: boolean
): RealityEvidenceSnapshot {
  return {
    isAnomalousReality: true,
    activeAnomalies: [{ anomalyId, deductionId, observable }],
  };
}

type ExpansionCase = {
  readonly anomalyId: string;
  readonly deductionId: string;
  readonly objectId: string;
  readonly positives: readonly string[];
  readonly negatives: readonly string[];
};

const BATCH_3_CASES: readonly ExpansionCase[] = [
  {
    anomalyId: 'A13',
    deductionId: 'mirror:delayed-reflection',
    objectId: 'mirror',
    positives: [
      'it copies me after a while',
      'my reflection lags behind my movement by a couple seconds',
      'mirror reflection repeats what i did seconds later',
      'refelction is delayd',
    ],
    negatives: [
      'the mirror is weird',
      'the mirror is empty',
      'my reflection is not delayed',
    ],
  },
  {
    anomalyId: 'A14',
    deductionId: 'mirror:missing-reflection',
    objectId: 'mirror',
    positives: [
      'the mirror is empty and does not show me',
      'i have no reflection in the mirror',
      'my reflection disappeared',
    ],
    negatives: ['mirror looks weird', 'reflection moves on its own'],
  },
  {
    anomalyId: 'A15',
    deductionId: 'mirror:wrong-appearance',
    objectId: 'mirror',
    positives: [
      'my reflection is wearing a hat',
      'it has a different outfit in the mirror',
      'my mirror image looks like another silhouette and wrong clothes',
    ],
    negatives: ['mirror is odd', 'no reflection in the mirror'],
  },
  {
    anomalyId: 'A16',
    deductionId: 'mirror:figure-behind',
    objectId: 'mirror',
    positives: [
      'someone is standing behind me in the mirror',
      'there is another person behind me in my reflection',
      'dark figure behind me when looking in the glass',
    ],
    negatives: ['mirror is cracked', 'my reflection disappeared'],
  },
  {
    anomalyId: 'A17',
    deductionId: 'television:frozen-room',
    objectId: 'television',
    positives: [
      'tv shows a frozen picture of an earlier room state',
      'the screen is stuck on an old image and does not update',
      'television shows a frozen snapshot of where i stood earlier',
    ],
    negatives: ['tv is weird', 'tv is off but still showing'],
  },
  {
    anomalyId: 'A18',
    deductionId: 'television:missing-furniture',
    objectId: 'television',
    positives: [
      "the bed isn't on the screen",
      'the wardrobe is missing on the television broadcast',
      'desk is not shown on the tv screen',
    ],
    negatives: ['tv shows weather', 'there are two people on tv'],
  },
  {
    anomalyId: 'A19',
    deductionId: 'television:still-broadcasting',
    objectId: 'television',
    positives: [
      'the tv is turned off but it is still showing a picture',
      'after i switched the tv off it kept broadcasting',
      'it keeps playing even when powered off',
    ],
    negatives: ['tv screen went black when turned off', 'tv is strange'],
  },
  {
    anomalyId: 'A20',
    deductionId: 'clock:skips-minutes',
    objectId: 'clock',
    positives: [
      'the clock keeps skipping several minutes ahead',
      'it suddenly jumps forward by minutes',
      'time leaps forward on the wall clock',
    ],
    negatives: ['the clock is running backwards', 'the clock is weird'],
  },
  {
    anomalyId: 'A21',
    deductionId: 'clock:two-times',
    objectId: 'clock',
    positives: [
      'the clock has two sets of hands',
      'there are four hands showing two different times',
      'it has an extra set of hands',
    ],
    negatives: ['clock hands are backwards', 'clock jumps minutes'],
  },
  {
    anomalyId: 'A22',
    deductionId: 'clock:watched-freeze',
    objectId: 'clock',
    positives: [
      'the clock freezes when i look at it and moves when i look away',
      'it stops ticking whenever i watch it',
      'hands pause while i am looking at it',
    ],
    negatives: ['the clock is completely broken', 'the clock runs backwards'],
  },
];

void describe('Phase 4.2 Batch 3 (A13–A22) NL evaluation & disambiguation', async () => {
  await it('correctly evaluates positives, typos, disambiguation, negatives, missing evidence & absent reality for A13–A22', () => {
    for (const c of BATCH_3_CASES) {
      const obs = makeEvidence(c.anomalyId, c.deductionId, true);
      const unobs = makeEvidence(c.anomalyId, c.deductionId, false);
      const absent: RealityEvidenceSnapshot = {
        isAnomalousReality: false,
        activeAnomalies: [],
      };

      for (const phrase of c.positives) {
        const res = evaluateHybridReportSync({
          objectId: c.objectId,
          text: phrase,
          evidence: obs,
        });
        assert.equal(res.outcome, 'full', `${c.anomalyId} pos "${phrase}"`);
        assert.equal(res.matchedAnomalyId, c.anomalyId);
      }

      const firstPos = c.positives[0]!;
      assert.equal(
        evaluateHybridReportSync({
          objectId: c.objectId,
          text: firstPos,
          evidence: unobs,
        }).outcome,
        'insufficient_evidence',
        `${c.anomalyId} unobs`
      );
      assert.equal(
        evaluateHybridReportSync({
          objectId: c.objectId,
          text: firstPos,
          evidence: absent,
        }).outcome,
        'incorrect',
        `${c.anomalyId} absent`
      );

      for (const neg of c.negatives) {
        const negRes = evaluateHybridReportSync({
          objectId: c.objectId,
          text: neg,
          evidence: obs,
        });
        assert.notEqual(
          negRes.outcome,
          'full',
          `${c.anomalyId} neg "${neg}" falsely accepted`
        );
      }
    }
  });
});
