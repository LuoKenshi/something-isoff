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

const BATCH_4_CASES: readonly ExpansionCase[] = [
  {
    anomalyId: 'A23',
    deductionId: 'lamp:light-without-power',
    objectId: 'lamp',
    positives: [
      'the lamp stays lit even when switched off',
      'lamp keeps glowing after i turned it off',
      'it is shining without power',
    ],
    negatives: ['lamp casts wrong shadow', 'lamp is strange'],
  },
  {
    anomalyId: 'A24',
    deductionId: 'lamp:opposite-light-pool',
    objectId: 'lamp',
    positives: [
      'lamp casts a light pool on the opposite side of the room',
      'the glow is shining across the room away from the lamp',
      'bright spotlight on the wrong side of the room',
    ],
    negatives: ['light follows me around', 'lamp is broken'],
  },
  {
    anomalyId: 'A25',
    deductionId: 'lamp:following-light-pool',
    objectId: 'lamp',
    positives: [
      'the light pool follows me everywhere around the bedroom',
      'lamp light tracks me across the floor independent of my shadow',
      'spotlight moves with me when i walk',
    ],
    negatives: ['light stays on when off', 'lamp is dim'],
  },
  {
    anomalyId: 'A26',
    deductionId: 'wardrobe:flooded-interior',
    objectId: 'wardrobe',
    positives: [
      'the wardrobe is flooded with water inside',
      'opening the wardrobe shows it is full of water',
      'there is standing water submerged at the bottom of the wardrobe',
    ],
    negatives: ['mini wardrobes nested inside', 'wardrobe doors are closed'],
  },
  {
    anomalyId: 'A27',
    deductionId: 'wardrobe:changing-contents',
    objectId: 'wardrobe',
    positives: [
      'every time i open the wardrobe the contents inside are different',
      'reopening the wardrobe swaps the stored items inside',
      'clothes inside the wardrobe changed after closing and reopening',
    ],
    negatives: ['wardrobe is full of water', 'mini wardrobes nested inside'],
  },
  {
    anomalyId: 'A28',
    deductionId: 'wardrobe:floating-clothes',
    objectId: 'wardrobe',
    positives: [
      'coats inside the wardrobe float in mid air without a rod',
      'clothes hover suspended inside the wardrobe with no hanger',
      'the jackets are floating inside the open closet',
    ],
    negatives: ['wardrobe is flooded', 'wardrobe is weird'],
  },
  {
    anomalyId: 'A29',
    deductionId: 'door:other-world',
    objectId: 'door',
    positives: [
      'opening the door shows a starry night sky over an ocean',
      'the doorway leads out to another world with stars',
      'outside the open door is a dark ocean and stars',
    ],
    negatives: [
      'brick wall behind the door',
      'door opens back into the bedroom',
    ],
  },
  {
    anomalyId: 'A30',
    deductionId: 'door:altered-bedroom',
    objectId: 'door',
    positives: [
      'opening the door reveals an altered rearranged bedroom on the other side',
      'there is a wrong version of this room behind the door',
      'behind the doorway the bedroom furniture is swapped around',
    ],
    negatives: ['brick wall behind door', 'starry ocean outside door'],
  },
  {
    anomalyId: 'A31',
    deductionId: 'door:brick-wall',
    objectId: 'door',
    positives: [
      'there is a solid brick wall right behind the open door',
      'opening the door shows bricks blocking the doorway',
      'the door opens onto a brick wall',
    ],
    negatives: ['starry sky outside door', 'door leads to normal hallway'],
  },
  {
    anomalyId: 'A32',
    deductionId: 'window:split-weather',
    objectId: 'window',
    positives: [
      'left pane is raining storm while the right pane shows clear sunshine',
      'window shows pouring rain on one side and sunny sky on the other',
      'impossible split weather outside the window',
    ],
    negatives: ['hills outside are upside down', 'window is pitch black'],
  },
  {
    anomalyId: 'A33',
    deductionId: 'window:looks-into-room',
    objectId: 'window',
    positives: [
      'the window looks back into this same bedroom',
      'looking through the window shows the inside of the bedroom',
      'outside the window is just the room itself with no outside',
    ],
    negatives: ['hills are upside down', 'one pane raining one pane sunny'],
  },
  {
    anomalyId: 'A34',
    deductionId: 'window:following-moon',
    objectId: 'window',
    positives: [
      'the moon outside the window moves to follow me across the room',
      'a bright moon slides along the window panes tracking me',
      'outside the window the moon follows where i walk',
    ],
    negatives: ['hills are upside down', 'storm and sun on opposite panes'],
  },
];

void describe('Phase 4.2 expanded anomalies (A13–A34) NL evaluation & disambiguation', async () => {
  await it('correctly evaluates positives, typos, disambiguation, negatives, missing evidence & absent reality for A13–A34', () => {
    for (const c of [...BATCH_3_CASES, ...BATCH_4_CASES]) {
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
