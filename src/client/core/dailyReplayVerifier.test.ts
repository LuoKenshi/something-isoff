import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateVerifiedReality,
  replayRealityActions,
} from '../../shared/dailyReplayVerifier.ts';
import type { RealityActionEvent } from '../../shared/dailyContract.ts';
import { DEFAULT_ANOMALY_REGISTRY } from '../../shared/game/anomalyDefinitions.ts';
import { BEDROOM_ROOM } from '../../shared/game/bedroomRoom.ts';
import type { ScenarioManifest } from '../../shared/game/anomalyTypes.ts';
import type { DraftDeduction } from '../../shared/game/sessionTypes.ts';

void describe('dailyReplayVerifier server-side determinism & anti-tamper', () => {
  void it('promotes anomalies deterministically from genuine walk/inspect/action traces', () => {
    const scenario: ScenarioManifest = {
      id: 'verify-a03',
      label: 'Reality 01',
      seed: 'verify-seed',
      environmentId: 'bedroom-01',
      anomalies: [{ anomalyId: 'A03' }],
    };

    const events: RealityActionEvent[] = [
      {
        kind: 'step',
        t: 1.0,
        x: 540,
        y: 310,
        facing: 'n',
        moving: true,
        inspectId: null,
      },
      {
        kind: 'action',
        t: 2.0,
        objectId: 'television',
        actionId: 'toggle_power',
        nextIsOn: true,
        nextIsOpen: false,
      },
      {
        kind: 'action',
        t: 3.0,
        objectId: 'television',
        actionId: 'next_channel',
        nextIsOn: true,
        nextIsOpen: false,
      },
      {
        kind: 'action',
        t: 4.0,
        objectId: 'television',
        actionId: 'next_channel',
        nextIsOn: true,
        nextIsOpen: false,
      },
      {
        kind: 'action',
        t: 5.0,
        objectId: 'television',
        actionId: 'next_channel',
        nextIsOn: true,
        nextIsOpen: false,
      },
      {
        kind: 'step',
        t: 6.0,
        x: 540,
        y: 310,
        facing: 'n',
        moving: false,
        inspectId: null,
      },
    ];

    const replay = replayRealityActions({
      room: BEDROOM_ROOM,
      registry: DEFAULT_ANOMALY_REGISTRY,
      scenario,
      events,
      durationUsedSeconds: 10,
    });

    const a03 = replay.verifiedSnapshots.find((s) => s.id === 'A03');
    assert.ok(a03);
    assert.equal(a03.symptomVisible, true);

    const draft: DraftDeduction = {
      id: 'd1',
      objectId: 'television',
      reportText:
        'Channel 0 shows this same bedroom with a second person standing there.',
      deductionId: 'nl-report',
      createdAtSeconds: 7,
      updatedAtSeconds: 7,
    };

    const evalRes = evaluateVerifiedReality({
      realityIndex: 0,
      realityLabel: 'Reality 01',
      scenario,
      durationUsedSeconds: 10,
      timedOut: false,
      declaredStable: false,
      drafts: [draft],
      replay,
    });

    assert.equal(evalRes.discoveredCount, 1);
    assert.equal(evalRes.correctDeductionCount, 1);
  });

  void it('rejects anomaly credit when events lack required interactions despite accurate report text', () => {
    const scenario: ScenarioManifest = {
      id: 'verify-a03-missing',
      label: 'Reality 01',
      seed: 'verify-seed-missing',
      environmentId: 'bedroom-01',
      anomalies: [{ anomalyId: 'A03' }],
    };

    const replay = replayRealityActions({
      room: BEDROOM_ROOM,
      registry: DEFAULT_ANOMALY_REGISTRY,
      scenario,
      events: [
        {
          kind: 'step',
          t: 2.0,
          x: 500,
          y: 400,
          facing: 's',
          moving: false,
          inspectId: null,
        },
      ],
      durationUsedSeconds: 10,
    });

    const a03 = replay.verifiedSnapshots.find((s) => s.id === 'A03');
    assert.ok(a03);
    assert.equal(a03.symptomVisible, false);

    const draft: DraftDeduction = {
      id: 'd1',
      objectId: 'television',
      reportText:
        'Channel 0 shows this same bedroom with a second person standing there.',
      deductionId: 'nl-report',
      createdAtSeconds: 5,
      updatedAtSeconds: 5,
    };

    const evalRes = evaluateVerifiedReality({
      realityIndex: 0,
      realityLabel: 'Reality 01',
      scenario,
      durationUsedSeconds: 10,
      timedOut: false,
      declaredStable: false,
      drafts: [draft],
      replay,
    });

    assert.equal(evalRes.discoveredCount, 0);
    assert.equal(evalRes.insufficientEvidenceCount, 1);
  });

  void it('clamps impossible teleport jumps in step traces', () => {
    const scenario: ScenarioManifest = {
      id: 'verify-clamp',
      label: 'Reality 01',
      seed: 'verify-clamp',
      environmentId: 'bedroom-01',
      anomalies: [{ anomalyId: 'A01' }],
    };

    const replay = replayRealityActions({
      room: BEDROOM_ROOM,
      registry: DEFAULT_ANOMALY_REGISTRY,
      scenario,
      events: [
        {
          kind: 'step',
          t: 0.1,
          x: 100,
          y: 400,
          facing: 's',
          moving: true,
          inspectId: null,
        },
        // Instant 800px jump in 0.05s directly to mirror
        {
          kind: 'step',
          t: 0.15,
          x: 576,
          y: 170,
          facing: 'n',
          moving: false,
          inspectId: null,
        },
      ],
      durationUsedSeconds: 1,
    });

    assert.ok(replay.clampedSteps >= 1);
  });
});
