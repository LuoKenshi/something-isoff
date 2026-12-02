// Run with Node 24; never imports corpus into production. Detailed failures are
// written for final review, not printed during staged development comparisons.
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import {
  heldoutReports,
  HELDOUT_VERSION,
  REDESIGNED_IDS,
} from './evaluation/heldout-v3.mjs';
import { ANOMALY_KNOWLEDGE_BASE } from '../src/shared/evaluation/anomalyKnowledgeBase.ts';
import { evaluateHybridReportSync } from '../src/shared/evaluation/hybridDeductionEvaluator.ts';

const stage = process.argv[2] ?? 'current';
if (!/^[a-z0-9-]+$/i.test(stage)) throw new Error('Invalid stage name');
const legacy = stage === 'baseline';
const heapBefore = process.memoryUsage().heapUsed;
const timings = [];
const totals = {
  positive: 0,
  accepted: 0,
  negative: 0,
  falseAccepted: 0,
  absentAccepted: 0,
  unobservedAccepted: 0,
  coveredAnomalies: new Set(),
};
const categories = {};
function evaluate(row, observable = true, present = true) {
  const kb = ANOMALY_KNOWLEDGE_BASE.find((e) => e.anomalyId === row.anomalyId);
  if (!kb) throw new Error(`Missing ${row.anomalyId}`);
  const start = performance.now();
  const r = evaluateHybridReportSync({
    objectId: row.objectId,
    text: row.text,
    evidence: {
      isAnomalousReality: present,
      activeAnomalies: present
        ? [
            {
              anomalyId: row.anomalyId,
              deductionId: kb.matchRules[0].canonicalDeductionId,
              observable,
            },
          ]
        : [],
    },
  });
  timings.push(performance.now() - start);
  return r;
}
const accepts = (r) => r.outcome === 'full' || r.outcome === 'partial_compound';
const rows = [];
for (const row of heldoutReports) {
  if (legacy && REDESIGNED_IDS.has(row.anomalyId)) continue;
  const result = evaluate(row);
  const accepted = accepts(result);
  const correct =
    row.expected === 'reject' ? !accepted : result.outcome === row.expected;
  totals.coveredAnomalies.add(row.anomalyId);
  const category = (categories[row.category] ??= { total: 0, correct: 0 });
  category.total++;
  if (correct) category.correct++;
  if (row.expected === 'reject') {
    totals.negative++;
    if (accepted) totals.falseAccepted++;
  } else {
    totals.positive++;
    if (correct) totals.accepted++;
    if (accepts(evaluate(row, false))) totals.unobservedAccepted++;
    if (accepts(evaluate(row, true, false))) totals.absentAccepted++;
  }
  rows.push({
    ...row,
    correct,
    outcome: result.outcome,
    interpretedAnomaly: result.languageResult.matchedAnomalyId,
    explanation: result.groundedExplanation,
  });
}
timings.sort((a, b) => a - b);
const positives = rows.filter(
  (r) => r.expected !== 'reject' && !REDESIGNED_IDS.has(r.anomalyId)
);
const negatives = rows.filter(
  (r) => r.expected === 'reject' && !REDESIGNED_IDS.has(r.anomalyId)
);
const summary = {
  stage,
  corpusVersion: HELDOUT_VERSION,
  corpusSha256: createHash('sha256')
    .update(JSON.stringify(heldoutReports))
    .digest('hex'),
  authorship:
    'AI-authored frozen synthetic holdout, separate from existing development examples; not external human validation.',
  totals: { ...totals, coveredAnomalies: totals.coveredAnomalies.size },
  categories,
  comparable44: {
    positive: positives.length,
    accepted: positives.filter((r) => r.correct).length,
    negative: negatives.length,
    falseAccepted: negatives.filter((r) => !r.correct).length,
  },
  latencyMs: {
    median: timings[Math.floor(timings.length * 0.5)],
    p95: timings[Math.floor(timings.length * 0.95)],
    max: timings.at(-1),
  },
  heapDeltaBytes: process.memoryUsage().heapUsed - heapBefore,
};
mkdirSync('docs/benchmarks/refinement', { recursive: true });
writeFileSync(
  `docs/benchmarks/refinement/language-${stage}.json`,
  JSON.stringify({ summary, rows }, null, 2) + '\n'
);
console.log(JSON.stringify(summary, null, 2));
