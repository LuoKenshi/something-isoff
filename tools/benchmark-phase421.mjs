// Node 24: node --experimental-strip-types tools/benchmark-phase421.mjs
// Frozen before this audit run. Do not tune production rules to these sentences.
import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import { ANOMALY_KNOWLEDGE_BASE } from '../src/shared/evaluation/anomalyKnowledgeBase.ts';
import { evaluateHybridReportSync } from '../src/shared/evaluation/hybridDeductionEvaluator.ts';
import { evaluateReportSemantics } from '../src/shared/evaluation/semanticEvaluator.ts';
import { generateStandardInvestigationManifest } from '../src/client/core/scenarioGenerator.ts';

const heldOut = [
  'My double raised its arm even though I never touched the controls.',
  'Seconds were counting down on that wall clock.',
  'The TV showed this bedroom with a second person in it.',
  'The chair shadow leaned toward the lit lamp.',
  'There was another tiny wardrobe inside the wardrobe, and another inside that.',
  'Beyond the doorway I could see this bedroom again.',
  'The scenery beyond the window had the ground above the sky.',
  'The paper beneath the pillow had different words each time I checked.',
  'The notebook and cup traded spots without me touching them.',
  'The chair ended up somewhere else while my back was turned.',
  'My log said I searched behind the wardrobe but I never did that.',
  'Time was going backwards and that made the lamp undo my switch and the wardrobe undo my opening it.',
  'The mirror copied each move a few seconds too late.',
  'I stood in front of the mirror but nobody was reflected.',
  'My reflection was wearing an outfit that was not mine.',
  'Somebody else appeared behind my reflection.',
  'The TV picture stayed stuck on where I used to be standing.',
  'The bed was in front of me but absent from the TV room picture.',
  'I turned the television off and it carried on showing its picture.',
  'The clock suddenly leapt several minutes forward.',
  'There were two sets of hands on one clock, disagreeing about the time.',
  'The clock only ticked when I stopped watching it.',
  'Switching off the lamp did not remove its glow.',
  'The lamps pool of light was way over on the other side of the room.',
  'A bright patch followed my feet across the floor.',
  'The wardrobe was full of water.',
  'I kept reopening the wardrobe and found different clothes each time.',
  'The clothes hung in empty air without anything supporting them.',
  'Through the open door I saw a star filled sea instead of a corridor.',
  'The doorway led to our bedroom except the furniture was in the wrong places.',
  'There were bricks immediately behind the open door.',
  'One window pane had rain and the other was sunny at the same time.',
  'Outside the window was the inside of this bedroom.',
  'The moon kept sliding sideways to stay opposite me.',
  'I lifted the pillow and it put itself back down.',
  'Something was wriggling underneath the blanket.',
  'There was an air gap between the pillow and the mattress.',
  'The bed grew longer right across the floor.',
  'Every new page of the desk book had the same text on it.',
  'The words in the desk book changed while I read them.',
  'The tipped mug kept its coffee sideways without spilling.',
  'Three copies of the same cup stood on the desk.',
  'The chair swivelled to face me wherever I went.',
  'The chair hung above the floor with its shadow below it.',
  'Walking close made the chair vanish, backing away brought it back.',
  'The log listed the identical entry three times.',
  'A notebook entry kept changing to dates that cannot exist.',
  'My log described what I was about to do before I did it.',
];

const accepted = (result) =>
  result.outcome === 'full' || result.outcome === 'partial_compound';
const timings = [];
const measure = (
  entry,
  text,
  observable = true,
  present = true,
  object = entry.primaryObjectIds[0]
) => {
  const start = performance.now();
  const result = evaluateHybridReportSync({
    objectId: object,
    text,
    evidence: {
      isAnomalousReality: present,
      activeAnomalies: present
        ? [
            {
              anomalyId: entry.anomalyId,
              deductionId: entry.matchRules[0].canonicalDeductionId,
              observable,
            },
          ]
        : [],
    },
  });
  timings.push(performance.now() - start);
  return result;
};
const corpus = {
  positives: 0,
  acceptedPositives: 0,
  negatives: 0,
  falsePositives: 0,
  absentAccepted: 0,
  unobservedAccepted: 0,
  missedPositives: [],
};
const rows = [];
for (const [i, entry] of ANOMALY_KNOWLEDGE_BASE.entries()) {
  for (const text of entry.positiveExamples) {
    corpus.positives++;
    if (accepted(measure(entry, text))) corpus.acceptedPositives++;
    else corpus.missedPositives.push({ id: entry.anomalyId, text });
    if (accepted(measure(entry, text, false))) corpus.unobservedAccepted++;
    if (accepted(measure(entry, text, true, false))) corpus.absentAccepted++;
  }
  for (const text of entry.negativeExamples) {
    corpus.negatives++;
    if (accepted(measure(entry, text))) corpus.falsePositives++;
  }
  const text = heldOut[i];
  if (!text) throw new Error('Missing held-out observation');
  const semantic = evaluateReportSemantics({
    objectId: entry.primaryObjectIds[0],
    text,
  });
  const result = measure(entry, text);
  rows.push({
    id: entry.anomalyId,
    text,
    accepted: accepted(result),
    outcome: result.outcome,
    aiEligible: semantic.needsAiAssistance,
    route: semantic.result.routingCategory,
  });
}
const distribution = {
  sessions: 1000,
  realities: 3000,
  counts: { 0: 0, 1: 0, 2: 0, 3: 0 },
  maximum: 0,
  maximumReports: 0,
  stableSessions: 0,
  selected: new Set(),
};
for (let i = 0; i < 1000; i++) {
  const manifest = generateStandardInvestigationManifest(`phase421-audit-${i}`);
  let stable = false;
  for (const reality of manifest.realities) {
    const count = reality.scenario.anomalies.length;
    distribution.counts[count] = (distribution.counts[count] ?? 0) + 1;
    distribution.maximum = Math.max(distribution.maximum, count);
    if (!count) stable = true;
    for (const anomaly of reality.scenario.anomalies)
      distribution.selected.add(anomaly.anomalyId);
  }
  if (stable) distribution.stableSessions++;
  distribution.maximumReports = Math.max(
    distribution.maximumReports,
    manifest.maxDeductionsPerReality
  );
}
timings.sort((a, b) => a - b);
const summary = {
  corpus,
  heldOut: {
    total: rows.length,
    accepted: rows.filter((r) => r.accepted).length,
    aiEligible: rows.filter((r) => r.aiEligible).length,
    missed: rows.filter((r) => !r.accepted),
  },
  latencyMs: {
    samples: timings.length,
    median: timings[Math.floor(timings.length * 0.5)],
    p95: timings[Math.floor(timings.length * 0.95)],
    max: timings.at(-1),
  },
  generator: { ...distribution, selected: [...distribution.selected].sort() },
  liveHybrid: {
    measured: false,
    reason:
      'No authorized live credentials or paid requests. Mock integration tests measure control flow only.',
  },
  rows,
};
writeFileSync(
  'docs/phase421-benchmark.json',
  JSON.stringify(summary, null, 2) + '\n'
);
console.log(JSON.stringify({ ...summary, rows: undefined }, null, 2));
