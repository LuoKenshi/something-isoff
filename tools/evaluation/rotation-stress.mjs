import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  newRotation,
  rotateDailyManifest,
} from '../../src/shared/game/dailyRotation.ts';
import { generateDailySessionManifest } from '../../src/shared/game/scenarioGenerator.ts';
import { DEFAULT_ANOMALY_REGISTRY } from '../../src/shared/game/anomalyDefinitions.ts';
import { validateScenarioManifest } from '../../src/shared/game/scenarios.ts';
import { BEDROOM_ROOM } from '../../src/shared/game/bedroomRoom.ts';
let state = newRotation('2026-12-09');
const appearances = Object.fromEntries(
  DEFAULT_ANOMALY_REGISTRY.getAll().map((d) => [d.id, []])
);
const cycles = new Map(),
  configurations = new Set(),
  arrangements = new Set();
let repeatedConfigurations = 0,
  repeatedArrangements = 0,
  stableDays = 0;
for (let day = 0; day < 4000; day++) {
  const date = new Date(Date.UTC(2026, 11, 9 + day)).toISOString().slice(0, 10);
  const template = generateDailySessionManifest({
    challengeId: `daily-v1-${date}`,
    utcDate: date,
    displayNumber: day + 1,
    seed: `sio:daily-v1-${date}`,
    generatorVersion: 'deck-v1',
  });
  const result = rotateDailyManifest(template, state, date);
  assert.deepEqual(result, rotateDailyManifest(template, state, date));
  state = result.state;
  const ids = result.assignments.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const a of result.assignments) {
    const cycle = cycles.get(a.cycle) ?? { ids: [], start: day, end: day };
    assert(!cycle.ids.includes(a.id));
    cycle.ids.push(a.id);
    cycle.end = day;
    cycles.set(a.cycle, cycle);
    appearances[a.id].push(day);
  }
  let stable = 0;
  const configuration = result.manifest.realities.map((r) =>
    r.scenario.anomalies
      .map((a) => a.anomalyId)
      .sort()
      .join(',')
  );
  for (const r of result.manifest.realities) {
    assert(
      validateScenarioManifest(
        r.scenario,
        BEDROOM_ROOM,
        DEFAULT_ANOMALY_REGISTRY
      ).valid
    );
    assert(r.scenario.anomalies.length <= 5);
    if (!r.scenario.anomalies.length) stable++;
  }
  assert(stable <= 1);
  if (stable) stableDays++;
  for (const config of configuration.filter(Boolean)) {
    if (configurations.has(config)) repeatedConfigurations++;
    configurations.add(config);
  }
  const arrangement = configuration.join('|');
  if (arrangements.has(arrangement)) repeatedArrangements++;
  arrangements.add(arrangement);
}
const complete = [...cycles.values()].slice(0, -1);
for (const c of complete) assert.equal(c.ids.length, 48);
const durations = complete.map((c) => c.end - c.start + 1);
const frequencies = Object.fromEntries(
  Object.entries(appearances).map(([id, days]) => {
    const gaps = days.slice(1).map((d, i) => d - days[i]);
    return [
      id,
      {
        appearances: days.length,
        minInterval: Math.min(...gaps),
        averageInterval: gaps.reduce((a, b) => a + b, 0) / gaps.length,
        consecutive: gaps.filter((g) => g === 1).length,
      },
    ];
  })
);
const report = {
  days: 4000,
  completeCycles: complete.length,
  cycleDuration: {
    min: Math.min(...durations),
    max: Math.max(...durations),
    mean: durations.reduce((a, b) => a + b, 0) / durations.length,
  },
  frequencies,
  consecutiveRepetitions: Object.values(frequencies).reduce(
    (a, f) => a + f.consecutive,
    0
  ),
  repeatedConfigurations,
  repeatedArrangements,
  stableDays,
  compatibilityViolations: 0,
  stalledCycles: 0,
  finalPartialCycle: state.used.length,
};
fs.mkdirSync('docs/benchmarks/phase62', { recursive: true });
fs.writeFileSync(
  'docs/benchmarks/phase62/rotation.json',
  JSON.stringify(report, null, 2) + '\n'
);
console.log(JSON.stringify({ ...report, frequencies: undefined }, null, 2));
