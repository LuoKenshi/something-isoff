import { readFileSync, writeFileSync } from 'node:fs';
import { fixture } from './inspect-report.mjs';
import { evaluateHybridReportSync } from '../../src/shared/evaluation/hybridDeductionEvaluator.ts';
const stage = process.argv[2];
if (!['before', 'after'].includes(stage)) throw Error('Choose before or after');
const phase61 = process.argv[3] === 'phase61';
const lines = readFileSync(
  new URL(
    phase61 ? './phase61-scenes.txt' : './heldout-scenes.txt',
    import.meta.url
  ),
  'utf8'
)
  .trim()
  .split(/\r?\n/);
if (lines.length !== 48) throw Error('Expected 48 scenes');
const rows = lines.map((line) => {
  const [id, objectId, positive, negative] = line.split('|');
  if (!id || !objectId || !positive || !negative)
    throw Error('Incomplete scene: ' + line);
  function run(text, selected, activeAnomalies) {
    const res = evaluateHybridReportSync({
      objectId: selected,
      text,
      evidence: {
        activeAnomalies,
        isAnomalousReality: !!activeAnomalies.length,
      },
    });
    return {
      outcome: res.outcome,
      inferred: res.languageResult.matchedAnomalyId,
      reason: res.rejectionCategory,
      explanation: res.groundedExplanation,
    };
  }
  const seen = [fixture(id)];
  return {
    id,
    positive,
    negative,
    valid: run(positive, objectId, seen),
    invalid: run(negative, objectId, seen),
    wrongSelection: run(positive, objectId === 'door' ? 'lamp' : 'door', seen),
    absent: run(positive, objectId, []),
    hidden: run(positive, objectId, [fixture(id, false)]),
  };
});
if (new Set(rows.map((row) => row.id)).size !== 48)
  throw Error('Expected 48 distinct anomalies');
rows.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(
  (phase61
    ? 'docs/benchmarks/phase61/scenes-'
    : 'docs/benchmarks/deep-semantic/scenes-') +
    stage +
    '.json',
  JSON.stringify(rows, null, 2) + '\n'
);
console.log('Recorded', rows.length, 'scenes');
