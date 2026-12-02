import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { ANOMALY_LIBRARY } from '../src/client/core/anomalyDefinitions.ts';
import {
  areAnomaliesCompatible,
  validateScenarioManifest,
} from '../src/client/core/scenarios.ts';
import { BEDROOM_ROOM } from '../src/client/core/bedroomRoom.ts';

const stage = process.argv[2] ?? 'current';
if (!/^[a-z0-9-]+$/i.test(stage)) throw new Error('Invalid stage name');
// Instrument a temporary copy. Count actual generation decisions without adding
// telemetry or mutable audit globals to production. Fail loudly on source drift.
let source = readFileSync('src/client/core/scenarioGenerator.ts', 'utf8');
const edits = [
  [
    'if (bestSelection.length === 0) {',
    'if (bestSelection.length === 0) { auditCounters.emptySelectionFallback++;',
  ],
  [
    'if (!check.valid) {',
    'if (!check.valid) { auditCounters.invalidManifestFallback++;',
  ],
  [
    'const eligible = pool.filter(\n    (def) =>\n      !excludedIds.has(def.id) &&\n      canAddAnomalyToReality(def, selectedInReality, budgetOptions)\n  );',
    `const eligible = pool.filter(def => {
      auditCounters.candidateChecks++;
      if (excludedIds.has(def.id)) { auditCounters.excluded++; return false; }
      if (selectedInReality.some(other => !areAnomaliesCompatible(other, def))) auditCounters.compatibilityRejected++;
      const allowed = canAddAnomalyToReality(def, selectedInReality, budgetOptions);
      if (!allowed) auditCounters.constraintRejected++;
      return allowed;
    });`,
  ],
];
source = source.replaceAll('\r\n', '\n');
for (const [before, after] of edits) {
  if (!source.includes(before))
    throw new Error(
      `Audit instrumentation requires update: ${before.slice(0, 60)}`
    );
  source = source.replace(before, after);
}
source = source.replace(
  /from '([^']+)'/g,
  (_, specifier) =>
    `from '${pathToFileURL(resolve('src/client/core', specifier)).href}'`
);
source +=
  '\nexport const auditCounters = {candidateChecks:0,excluded:0,compatibilityRejected:0,constraintRejected:0,emptySelectionFallback:0,invalidManifestFallback:0};\n';
mkdirSync('tmp/refinement-baseline', { recursive: true });
const file = resolve('tmp/refinement-generator-audited.ts');
writeFileSync(file, source);
const {
  generateStandardInvestigationManifest,
  generateDailySessionManifest,
  auditCounters,
} = await import(pathToFileURL(file));
const defs = new Map(ANOMALY_LIBRARY.map((d) => [d.id, d]));
function audit(count, daily) {
  const frequencies = {},
    categories = {},
    byReality = [{}, {}, {}],
    pairs = {},
    counts = {};
  const scenarios = new Map();
  const expectedTimes = [];
  let stableSessions = 0,
    repeatWithinSession = 0,
    adjacentSharedIds = 0,
    adjacentSameScenarios = 0;
  let previous = new Set(),
    previousScenarios = new Set();
  for (let index = 0; index < count; index++) {
    const date = new Date(Date.UTC(2027, 0, 1) + index * 86400000)
      .toISOString()
      .slice(0, 10);
    const manifest = daily
      ? generateDailySessionManifest({
          challengeId: `daily-${date}`,
          utcDate: date,
          displayNumber: index + 1,
          seed: `daily-${date}`,
          previousDayAnomalyIds: [...previous],
        })
      : generateStandardInvestigationManifest(`refinement-audit-${index}`);
    let stable = false;
    const sessionIds = new Set(),
      currentScenarios = new Set();
    for (const [slot, reality] of manifest.realities.entries()) {
      const entries = reality.scenario.anomalies;
      if (!validateScenarioManifest(reality.scenario, BEDROOM_ROOM).valid)
        throw new Error('Invalid generated scenario');
      counts[entries.length] = (counts[entries.length] ?? 0) + 1;
      stable ||= entries.length === 0;
      const ids = entries.map((e) => e.anomalyId).sort();
      const signature = ids.join(',');
      if (signature) {
        scenarios.set(signature, (scenarios.get(signature) ?? 0) + 1);
        currentScenarios.add(signature);
      }
      let time = 0;
      for (const id of ids) {
        if (sessionIds.has(id)) repeatWithinSession++;
        sessionIds.add(id);
        frequencies[id] = (frequencies[id] ?? 0) + 1;
        byReality[slot][id] = (byReality[slot][id] ?? 0) + 1;
        const def = defs.get(id);
        const category = def.primaryObjectId;
        categories[category] = (categories[category] ?? 0) + 1;
        time += def.expectedDiscoverySeconds ?? 20;
      }
      expectedTimes.push(time);
      for (let a = 0; a < ids.length; a++)
        for (let b = a + 1; b < ids.length; b++) {
          if (!areAnomaliesCompatible(defs.get(ids[a]), defs.get(ids[b])))
            throw new Error('Incompatible pair');
          const key = `${ids[a]},${ids[b]}`;
          pairs[key] = (pairs[key] ?? 0) + 1;
        }
    }
    if (stable) stableSessions++;
    adjacentSharedIds += [...sessionIds].filter((id) =>
      previous.has(id)
    ).length;
    adjacentSameScenarios += [...currentScenarios].filter((s) =>
      previousScenarios.has(s)
    ).length;
    previous = sessionIds;
    previousScenarios = currentScenarios;
  }
  expectedTimes.sort((a, b) => a - b);
  return {
    sessions: count,
    realities: count * 3,
    counts,
    stableSessions,
    repeatWithinSession,
    frequencies,
    categories,
    byReality,
    adjacentSharedIds,
    adjacentSameScenarios,
    meanSharedIdsBetweenConsecutiveSessions: adjacentSharedIds / (count - 1),
    repeatedNonstableCombinations: [...scenarios].filter(([, n]) => n > 1)
      .length,
    uniqueNonstableCombinations: scenarios.size,
    mostCommonPairs: Object.entries(pairs)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20),
    expectedDiscoverySeconds: {
      median: expectedTimes[Math.floor(expectedTimes.length * 0.5)],
      p95: expectedTimes[Math.floor(expectedTimes.length * 0.95)],
      max: expectedTimes.at(-1),
    },
    unreachable: ANOMALY_LIBRARY.filter((d) => !frequencies[d.id]).map(
      (d) => d.id
    ),
  };
}
const result = {
  stage,
  synthetic: audit(10000, false),
  consecutiveDates: audit(3650, true),
  counters: auditCounters,
};
mkdirSync('docs/benchmarks/refinement', { recursive: true });
writeFileSync(
  `docs/benchmarks/refinement/generation-${stage}.json`,
  JSON.stringify(result, null, 2) + '\n'
);
console.log(
  JSON.stringify({
    stage,
    counts: result.synthetic.counts,
    dailyCounts: result.consecutiveDates.counts,
    counters: auditCounters,
  })
);
