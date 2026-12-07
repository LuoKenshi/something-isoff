import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { inspect } from './inspect-report.mjs';
import {
  replayRealityActions,
  evaluateVerifiedReality,
} from '../../src/shared/dailyReplayVerifier.ts';
import {
  buildEvidenceSnapshot,
  evaluateRealitySubmission,
} from '../../src/client/core/deduction.ts';

const path = process.argv[2];
if (!path)
  throw Error('Usage: node tools/evaluation/inspect-replay.mjs fixture.json');
const input = JSON.parse(readFileSync(path, 'utf8'));
const replay = replayRealityActions(input);
const evidence = buildEvidenceSnapshot(replay.verifiedSnapshots);
const start = performance.now();
const server = evaluateVerifiedReality({ ...input, replay });
const serverEvaluationMs = performance.now() - start;
const client = evaluateRealitySubmission({
  ...input,
  anomalySnapshots: replay.verifiedSnapshots,
});
console.log(
  JSON.stringify(
    {
      replay,
      serverEvaluationMs,
      clientServerParity: JSON.stringify(client) === JSON.stringify(server),
      reports: input.drafts.map((draft) =>
        inspect({
          objectId: draft.objectId,
          additionalObjectIds: draft.additionalObjectIds,
          text: draft.reportText,
          evidence,
        })
      ),
      lockedResults: server.lockedDeductions,
    },
    null,
    2
  )
);
