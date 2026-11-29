import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANOMALY_LIBRARY,
  DEFAULT_ANOMALY_REGISTRY,
} from './anomalyDefinitions.ts';
import type { ScenarioManifest } from './anomalyTypes.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { createSeededRng } from './prng.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_NORMAL,
  SCENARIO_SHOWCASE_THREE,
  SCENARIO_TIME_INFECTION,
  validateScenarioManifest,
} from './scenarios.ts';

void describe('scenarios & registry', async () => {
  await it('registers all 48 Phase 4.2 anomalies cleanly in the default registry', () => {
    assert.equal(ANOMALY_LIBRARY.length, 48);
    for (const def of ANOMALY_LIBRARY) {
      assert.equal(DEFAULT_ANOMALY_REGISTRY.has(def.id), true);
    }
  });

  await it('validates normal, showcase, time infection, and single-anomaly scenarios', () => {
    for (const manifest of [
      SCENARIO_NORMAL,
      SCENARIO_SHOWCASE_THREE,
      SCENARIO_TIME_INFECTION,
      ...ANOMALY_LIBRARY.map((d) =>
        createSingleAnomalyScenario(d.id, DEFAULT_ANOMALY_REGISTRY)
      ),
    ]) {
      const res = validateScenarioManifest(
        manifest,
        BEDROOM_ROOM,
        DEFAULT_ANOMALY_REGISTRY
      );
      assert.equal(res.valid, true, `${manifest.id}: ${res.errors.join('; ')}`);
    }
  });

  await it('rejects duplicate IDs, conflicting anomalies, missing objects, and negative timing', () => {
    const invalid: ScenarioManifest = {
      id: 'bad-manifest',
      label: 'Bad',
      seed: 'bad',
      environmentId: 'bedroom-01',
      anomalies: [
        {
          anomalyId: 'A02',
          activationOverride: { type: 'elapsed', seconds: -1 },
        },
        { anomalyId: 'A02' }, // duplicate
        { anomalyId: 'A12' }, // conflicts with A02
        { anomalyId: 'UNKNOWN_99' },
      ],
    };

    const res = validateScenarioManifest(
      invalid,
      BEDROOM_ROOM,
      DEFAULT_ANOMALY_REGISTRY
    );
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes('Duplicate anomaly id')));
    assert.ok(res.errors.some((e) => e.includes('conflicting anomalies')));
    assert.ok(res.errors.some((e) => e.includes('Unknown anomaly id')));
    assert.ok(res.errors.some((e) => e.includes('invalid elapsed seconds')));
  });

  await it('produces identical sequences from seeded PRNG for equal seeds', () => {
    const r1 = createSeededRng('daily-2026-11-27');
    const r2 = createSeededRng('daily-2026-11-27');
    const seq1 = [r1(), r1(), r1(), r1()];
    const seq2 = [r2(), r2(), r2(), r2()];
    assert.deepEqual(seq1, seq2);
  });
});
