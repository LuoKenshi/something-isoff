import { pathToFileURL } from 'node:url';
import { normalizeReportText } from '../../src/shared/evaluation/textNormalization.ts';
import { evaluateReportRules } from '../../src/shared/evaluation/ruleBasedEvaluator.ts';
import { evaluateReportSemantics } from '../../src/shared/evaluation/semanticEvaluator.ts';
import { evaluateHybridReportSync } from '../../src/shared/evaluation/hybridDeductionEvaluator.ts';
import { KNOWLEDGE_BY_ANOMALY_ID } from '../../src/shared/evaluation/anomalyKnowledgeBase.ts';

export function fixture(id, observable = true) {
  const entry = KNOWLEDGE_BY_ANOMALY_ID.get(id);
  if (!entry) throw Error('Unknown anomaly: ' + id);
  return {
    anomalyId: id,
    deductionId: entry.matchRules[0].canonicalDeductionId,
    observable,
  };
}

export function inspect(input) {
  const semantics = evaluateReportSemantics(input);
  const resolvedSubject = semantics.repairedSubject ?? input.objectId;
  const rules = evaluateReportRules({ ...input, objectId: resolvedSubject });
  const corrections = [];
  const normalization = normalizeReportText(input.text, (from, to) =>
    corrections.push({ from, to })
  );
  const result = evaluateHybridReportSync(input);
  return {
    input,
    normalization: { ...normalization, spellingCorrections: corrections },
    extraction: rules.extraction,
    candidates: semantics.rankedCandidates,
    interpretation: semantics.result,
    resolvedSubject,
    evidenceDecision: {
      interpretationReachedEvidence: [
        'matched',
        'partially_matched',
        'ambiguous',
      ].includes(semantics.result.status),
      creditedAnomaly:
        result.outcome === 'full' || result.outcome === 'partial_compound'
          ? result.matchedAnomalyId
          : null,
      decision: result.rejectionCategory ?? result.outcome,
    },
    result,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [objectId, text, ...states] = process.argv.slice(2);
  if (!objectId || !text)
    throw Error(
      'Usage: node tools/evaluation/inspect-report.mjs OBJECT "report" [A29:seen A24:hidden A12:active ...]'
    );
  const activeAnomalies = states.map((state) => {
    const [id, visibility, ...extra] = state.split(':');
    if (extra.length || !['seen', 'hidden', 'active'].includes(visibility))
      throw Error('Use :seen, :hidden or :active');
    const evidence = fixture(id, visibility === 'seen');
    return visibility === 'active' ? { ...evidence, active: true } : evidence;
  });
  console.log(
    JSON.stringify(
      inspect({
        objectId,
        text,
        evidence: {
          isAnomalousReality: !!activeAnomalies.length,
          activeAnomalies,
        },
      }),
      null,
      2
    )
  );
}
