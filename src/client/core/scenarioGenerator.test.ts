import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDailyChallengeBanner } from '../../shared/challenge.ts';
import { DEFAULT_ANOMALY_REGISTRY } from './anomalyDefinitions.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import {
  areAnomaliesCompatible,
  validateScenarioManifest,
} from './scenarios.ts';
import {
  createFreshSessionSeed,
  generateCompatibleScenario,
  generateDailySessionManifest,
  generateRandomPracticeManifest,
  generateStandardInvestigationManifest,
} from './scenarioGenerator.ts';
import { validateSessionManifest } from './sessionManifests.ts';

void describe('Scenario generator, compatibility & 1,000-seed statistical validation', async () => {
  await it('enforces deterministic daily-compatible generation and consecutive-day de-duplication', () => {
    const a = generateDailySessionManifest({
      challengeId: 'daily-2026-06-15',
      utcDate: '2026-06-15',
      displayNumber: 27,
      seed: 'server-daily-secret-2026-06-15',
    });
    const b = generateDailySessionManifest({
      challengeId: 'daily-2026-06-15',
      utcDate: '2026-06-15',
      displayNumber: 27,
      seed: 'server-daily-secret-2026-06-15',
    });

    assert.deepEqual(a, b);
    assert.equal(a.preparationUntimed, true);
    assert.equal(a.orientationDurationSeconds, 0);
    assert.equal(a.timingEnabled, true);
    assert.equal(a.realities.length, 3);
    assert.ok(a.dailyIdentity !== undefined);
    assert.equal(
      formatDailyChallengeBanner(a.dailyIdentity),
      'Daily #027 · Three realities · One investigation'
    );
    for (const r of a.realities) {
      assert.equal(r.durationSeconds, 150);
    }

    const check = validateSessionManifest(
      a,
      BEDROOM_ROOM,
      DEFAULT_ANOMALY_REGISTRY
    );
    assert.equal(check.valid, true, check.errors.join('; '));

    const prevIds = a.realities.flatMap((r) =>
      r.scenario.anomalies.map((x) => x.anomalyId)
    );
    const nextDay = generateDailySessionManifest({
      challengeId: 'daily-2026-06-16',
      utcDate: '2026-06-16',
      displayNumber: 28,
      seed: 'server-daily-secret-2026-06-16',
      previousDayAnomalyIds: prevIds,
    });
    const nextIds = nextDay.realities.flatMap((r) =>
      r.scenario.anomalies.map((x) => x.anomalyId)
    );
    assert.notDeepEqual(prevIds, nextIds);
  });

  await it('produces distinct fresh practice & standard seeds without fixed sequences', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const std = generateStandardInvestigationManifest(
        createFreshSessionSeed('std')
      );
      const prac = generateRandomPracticeManifest(
        createFreshSessionSeed('prac')
      );
      assert.equal(prac.timingEnabled, false);
      assert.equal(prac.allowDeveloperControls, true);
      assert.equal(std.timingEnabled, true);
      assert.equal(std.allowDeveloperControls, false);

      const sig = std.realities
        .map((r) => r.scenario.anomalies.map((x) => x.anomalyId).join('+'))
        .join('|');
      seen.add(sig);
    }
    assert.ok(seen.size >= 6);
  });

  await it('validates 1,000+ generated seeds for compatibility, budgets, stable rate, difficulty & reachability', () => {
    const SEED_COUNT = 1000;
    const allDefs = DEFAULT_ANOMALY_REGISTRY.getAll();
    const selectionCounts = new Map<string, number>();
    for (const d of allDefs) {
      selectionCounts.set(d.id, 0);
    }

    let stableRealityTotal = 0;
    let totalRealities = 0;
    let totalExpectedSeconds = 0;
    let anomalousRealities = 0;

    for (let i = 0; i < SEED_COUNT; i += 1) {
      const manifest = generateDailySessionManifest({
        challengeId: `stress-${i}`,
        utcDate: '2026-07-01',
        displayNumber: i + 1,
        seed: `seed-stress-${i}`,
      });

      const sessionValid = validateSessionManifest(
        manifest,
        BEDROOM_ROOM,
        DEFAULT_ANOMALY_REGISTRY
      );
      assert.equal(
        sessionValid.valid,
        true,
        `Seed ${i} failed validation: ${sessionValid.errors.join('; ')}`
      );

      let stableInSession = 0;
      const seenInSession = new Set<string>();

      for (const r of manifest.realities) {
        totalRealities += 1;
        const scCheck = validateScenarioManifest(
          r.scenario,
          BEDROOM_ROOM,
          DEFAULT_ANOMALY_REGISTRY
        );
        assert.equal(scCheck.valid, true, scCheck.errors.join('; '));

        if (r.scenario.anomalies.length === 0) {
          stableInSession += 1;
          stableRealityTotal += 1;
          continue;
        }

        anomalousRealities += 1;
        let reportBudget = 0;
        let expectedSec = 0;

        for (let idxA = 0; idxA < r.scenario.anomalies.length; idxA += 1) {
          const entryA = r.scenario.anomalies[idxA];
          if (entryA === undefined) continue;
          const defA = DEFAULT_ANOMALY_REGISTRY.get(entryA.anomalyId);
          assert.ok(defA !== undefined);

          assert.equal(
            seenInSession.has(defA.id),
            false,
            `Duplicate anomaly ${defA.id} across realities in seed ${i}`
          );
          seenInSession.add(defA.id);

          selectionCounts.set(defA.id, (selectionCounts.get(defA.id) ?? 0) + 1);
          reportBudget += defA.reportBudgetCost ?? 1;
          expectedSec += defA.expectedDiscoverySeconds ?? 20;

          for (
            let idxB = idxA + 1;
            idxB < r.scenario.anomalies.length;
            idxB += 1
          ) {
            const entryB = r.scenario.anomalies[idxB];
            if (entryB === undefined) continue;
            const defB = DEFAULT_ANOMALY_REGISTRY.get(entryB.anomalyId);
            assert.ok(defB !== undefined);
            assert.equal(
              areAnomaliesCompatible(defA, defB),
              true,
              `Incompatible ${defA.id}+${defB.id} in seed ${i}`
            );
          }
        }

        assert.ok(reportBudget <= manifest.maxDeductionsPerReality);
        assert.ok(expectedSec <= 135);
        totalExpectedSeconds += expectedSec;
      }

      assert.ok(stableInSession <= 1);
    }

    assert.equal(totalRealities, SEED_COUNT * 3);
    const stableRate = stableRealityTotal / SEED_COUNT;
    assert.ok(
      stableRate >= 0.08 && stableRate <= 0.3,
      `Unexpected stable session rate: ${stableRate}`
    );

    // Every registered anomaly must remain reachable across 1,000 seeds
    for (const def of allDefs) {
      const count = selectionCounts.get(def.id) ?? 0;
      assert.ok(
        count > 0,
        `Anomaly ${def.id} (${def.internalName}) was never selected in ${SEED_COUNT} seeds`
      );
    }

    const avgExpected = totalExpectedSeconds / Math.max(1, anomalousRealities);
    assert.ok(avgExpected > 15 && avgExpected < 110);

    // Ensure fallback handles empty/impossible over-constrained exclusions cleanly
    const allIds = new Set(allDefs.map((d) => d.id));
    const fallback = generateCompatibleScenario({
      id: 'fallback-check',
      label: 'Fallback',
      seed: 'fb-1',
      targetCount: 2,
      excludedIds: allIds,
    });
    assert.equal(
      fallback.anomalies.length,
      0,
      'fallback must respect session exclusions'
    );
  });
});
