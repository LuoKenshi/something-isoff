import {
  ANOMALY_KNOWLEDGE_BASE,
  KNOWLEDGE_BY_ANOMALY_ID,
} from './anomalyKnowledgeBase.ts';
import {
  EVALUATOR_VERSION,
  type AlternativeInterpretation,
  type LanguageEvaluationResult,
} from './naturalLanguageTypes.ts';
import {
  evaluateReportRules,
  type RuleCandidateMatch,
} from './ruleBasedEvaluator.ts';

const VAGUE_DESCRIPTOR_RE =
  /\b(?:weird|strange|odd|creepy|eerie|off|wrong|broken|glitch(?:ing|ed|y)?|buggy|suspicious|unusual|different|bizarre|messed up|acting up|something wrong)\b/;

const SPECIFIC_BEHAVIOR_CONCEPTS = new Set<string>([
  'not_copying',
  'independent_action',
  'time_backward',
  'time_frozen',
  'time_fast_or_slow',
  'shows_bedroom',
  'channel_zero_ref',
  'second_figure',
  'shadow_toward_light',
  'nested_interior',
  'door_loops_room',
  'upside_down',
  'note_changes',
  'moved_position',
  'unobserved',
  'unexplained_entry',
  'action_reverted',
  'autonomous_state_revert',
  'causal_link',
  'reflection_missing',
  'mirror_frame_subject',
  'tv_future_or_power',
  'wardrobe_void',
  'door_wrong_behavior',
  'window_wrong_behavior',
  'duplicate_or_disappear',
  'shadow_vague',
]);

function computeTokenJaccard(
  reportTokens: readonly string[],
  referencePhrases: readonly string[]
): number {
  const reportSet = new Set(reportTokens);
  if (reportSet.size === 0) return 0;

  let best = 0;
  for (const phrase of referencePhrases) {
    const refTokens = phrase
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2);
    if (refTokens.length === 0) continue;

    let intersection = 0;
    for (const token of refTokens) {
      if (reportSet.has(token)) {
        intersection += 1;
      }
    }
    const union = new Set([...reportSet, ...refTokens]).size;
    const score = union > 0 ? intersection / union : 0;
    if (score > best) {
      best = score;
    }
  }
  return best;
}

function isTooVagueReport(
  normalizedText: string,
  tokens: readonly string[],
  concepts: readonly string[]
): boolean {
  const hasSpecificConcept = concepts.some((c) =>
    SPECIFIC_BEHAVIOR_CONCEPTS.has(c)
  );
  if (hasSpecificConcept) {
    return false;
  }

  if (tokens.length <= 2) {
    return true;
  }

  if (VAGUE_DESCRIPTOR_RE.test(normalizedText)) {
    return true;
  }

  return tokens.length <= 6;
}

function inferAdditionalObjects(
  primaryObjectId: string,
  mentionedObjectIds: readonly string[],
  explicitAdditional: readonly string[]
): readonly string[] {
  const result = new Set<string>(explicitAdditional);
  for (const mentioned of mentionedObjectIds) {
    if (mentioned !== primaryObjectId && mentioned !== 'room') {
      result.add(mentioned);
    }
  }
  return [...result];
}

export type SemanticEvaluationOutput = {
  readonly result: LanguageEvaluationResult;
  readonly needsAiAssistance: boolean;
  readonly rankedCandidates: readonly RuleCandidateMatch[];
};

/**
 * Combines rule-based concept extraction with lexical/semantic proximity
 * scoring, contradiction detection, vagueness detection, and ambiguity checks.
 */
export function evaluateReportSemantics(input: {
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly text: string;
}): SemanticEvaluationOutput {
  const explicitAdditional = input.additionalObjectIds ?? [];
  const ruleOutput = evaluateReportRules(input);
  const { extraction, candidates, negatedTargetConcepts } = ruleOutput;

  const inferredAdditionalObjectIds = inferAdditionalObjects(
    input.objectId,
    extraction.mentionedObjectIds,
    explicitAdditional
  );

  // 1. Adversarial or empty/noise reports
  if (extraction.isAdversarialOrNoise) {
    return {
      needsAiAssistance: false,
      rankedCandidates: candidates,
      result: {
        status: 'no_supported_match',
        routingCategory: 'gibberish_or_abusive',
        rejectionCategory: 'unrecognizable',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: extraction.concepts,
        missingConcepts: [],
        contradictions: [
          'Your report did not contain a recognisable observation.',
        ],
        alternativeInterpretations: [],
        confidence: 0,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 2. Anti-shotgun protection: stuffing >= 3 unrelated anomaly claims
  if (extraction.unrelatedAnomalyClaimCount >= 3) {
    return {
      needsAiAssistance: false,
      rankedCandidates: candidates,
      result: {
        status: 'no_supported_match',
        routingCategory: 'clear_rejection',
        rejectionCategory: 'unrecognizable',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: extraction.concepts,
        missingConcepts: [],
        contradictions: [
          'Your report combined multiple unrelated claims into a single deduction.',
        ],
        alternativeInterpretations: [],
        confidence: 0.1,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 3. Direct logical contradictions or explicit negation of target mechanics
  if (
    extraction.contradictionReasons.length > 0 ||
    (negatedTargetConcepts.length > 0 &&
      candidates.every((c) => c.missingConcepts.length > 0))
  ) {
    const reasons =
      extraction.contradictionReasons.length > 0
        ? extraction.contradictionReasons
        : negatedTargetConcepts.map(
            (c) => `Your report explicitly negated key behaviour (${c}).`
          );

    return {
      needsAiAssistance: false,
      rankedCandidates: candidates,
      result: {
        status: 'contradicted',
        routingCategory: 'clear_rejection',
        rejectionCategory: 'contradicted',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: extraction.concepts,
        missingConcepts: [],
        contradictions: reasons,
        alternativeInterpretations: [],
        confidence: 0.15,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 4. Explicit wrong-behavior or disconfirmed claims (e.g. frozen clock, missing reflection)
  const topCandidate = candidates[0];
  if (
    topCandidate !== undefined &&
    (topCandidate.disconfirmingHits.length > 0 ||
      topCandidate.wrongBehaviorHits.length > 0)
  ) {
    return {
      needsAiAssistance: false,
      rankedCandidates: candidates,
      result: {
        status:
          topCandidate.disconfirmingHits.length > 0
            ? 'contradicted'
            : 'no_supported_match',
        routingCategory: 'clear_rejection',
        rejectionCategory:
          topCandidate.disconfirmingHits.length > 0
            ? 'contradicted'
            : 'incorrect_interpretation',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: topCandidate.matchedConcepts,
        missingConcepts: topCandidate.missingConcepts,
        contradictions:
          topCandidate.disconfirmingHits.length > 0
            ? [
                "Your report contained conflicting descriptions of the object's behaviour.",
              ]
            : [],
        alternativeInterpretations: [],
        confidence: 0.18,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 5. Vagueness check (before weak partial inference)
  if (
    isTooVagueReport(
      extraction.normalizedText,
      extraction.tokens,
      extraction.concepts
    )
  ) {
    return {
      needsAiAssistance: false,
      rankedCandidates: candidates,
      result: {
        status: 'too_vague',
        routingCategory: 'clear_rejection',
        rejectionCategory: 'too_vague',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: extraction.concepts,
        missingConcepts: [],
        contradictions: [],
        alternativeInterpretations: [],
        confidence: 0.2,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 6. Enrich candidate scores with lexical similarity on canonical descriptions/examples
  const enriched = candidates.map((candidate) => {
    const kb = KNOWLEDGE_BY_ANOMALY_ID.get(candidate.anomalyId);
    const lexicalBonus =
      kb !== undefined
        ? computeTokenJaccard(extraction.tokens, [
            kb.canonicalBehavior,
            ...kb.positiveExamples,
          ]) * 0.14
        : 0;
    const adjustedScore = Math.min(
      1,
      Number((candidate.score + lexicalBonus).toFixed(4))
    );
    return {
      ...candidate,
      score: adjustedScore,
    };
  });
  enriched.sort((a, b) => b.score - a.score);

  const best = enriched[0];
  if (best === undefined || best.missingConcepts.length > 0) {
    // Check if an unmentioned object is clearly described on the wrong selected object
    const anyCrossObjectHint = ANOMALY_KNOWLEDGE_BASE.find((entry) =>
      entry.matchRules.some((rule) =>
        rule.anyOfGroups.every((group) =>
          group.some((c) => extraction.concepts.includes(c))
        )
      )
    );

    const hasSpecificConcept = extraction.concepts.some((c) =>
      SPECIFIC_BEHAVIOR_CONCEPTS.has(c)
    );
    const looksMeaningful =
      extraction.tokens.length >= 3 &&
      (hasSpecificConcept ||
        !VAGUE_DESCRIPTOR_RE.test(extraction.normalizedText)) &&
      anyCrossObjectHint === undefined;

    return {
      needsAiAssistance: looksMeaningful,
      rankedCandidates: enriched,
      result: {
        status: 'no_supported_match',
        routingCategory: looksMeaningful
          ? 'potentially_meaningful_unmatched'
          : 'clear_rejection',
        rejectionCategory:
          anyCrossObjectHint !== undefined
            ? 'not_in_reality'
            : 'unrecognizable',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: best?.matchedConcepts ?? extraction.concepts,
        missingConcepts: best?.missingConcepts ?? [],
        contradictions: [],
        alternativeInterpretations: enriched
          .slice(0, 3)
          .map((c): AlternativeInterpretation => ({
            anomalyId: c.anomalyId,
            deductionId: c.canonicalDeductionId,
            score: c.score,
          })),
        confidence: best?.score ?? 0.15,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 7. Ambiguity check: distinct canonicalDeductionIds both fully matched at very close scores
  // Note: A full compound match strictly subsumes its single-anomaly sub-rule (e.g. A12 > A02).
  const bestKb = KNOWLEDGE_BY_ANOMALY_ID.get(best.anomalyId);
  const competingDistinct = enriched.find((other) => {
    if (
      other.canonicalDeductionId === best.canonicalDeductionId ||
      other.missingConcepts.length > 0 ||
      best.score - other.score >= 0.08
    ) {
      return false;
    }
    if (
      bestKb?.isCompound &&
      best.matchType === 'full' &&
      other.canonicalDeductionId === 'clock:running-backwards'
    ) {
      return false;
    }
    return true;
  });

  if (competingDistinct !== undefined) {
    return {
      needsAiAssistance: true,
      rankedCandidates: enriched,
      result: {
        status: 'ambiguous',
        routingCategory: 'ambiguous',
        rejectionCategory: 'too_vague',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: best.matchedConcepts,
        missingConcepts: [],
        contradictions: [],
        alternativeInterpretations: [best, competingDistinct].map(
          (c): AlternativeInterpretation => ({
            anomalyId: c.anomalyId,
            deductionId: c.canonicalDeductionId,
            score: c.score,
          })
        ),
        confidence: best.score,
        method: 'deterministic',
        evaluatorVersion: EVALUATOR_VERSION,
        partialCompoundOnly: false,
        inferredAdditionalObjectIds,
      },
    };
  }

  // 8. Clear full or partial match
  const partialCompoundOnly = best.matchType === 'partial';
  return {
    needsAiAssistance: false,
    rankedCandidates: enriched,
    result: {
      status: partialCompoundOnly ? 'partially_matched' : 'matched',
      routingCategory: 'clear_match',
      canonicalDeductionId: best.canonicalDeductionId,
      matchedAnomalyId: best.anomalyId,
      matchedSymptomTag: best.symptomTag ?? null,
      matchedConcepts: best.matchedConcepts,
      missingConcepts: best.missingConcepts,
      contradictions: [],
      alternativeInterpretations: enriched
        .slice(1, 3)
        .map((c): AlternativeInterpretation => ({
          anomalyId: c.anomalyId,
          deductionId: c.canonicalDeductionId,
          score: c.score,
        })),
      confidence: Math.max(0.75, best.score),
      method: 'deterministic',
      evaluatorVersion: EVALUATOR_VERSION,
      partialCompoundOnly,
      inferredAdditionalObjectIds,
    },
  };
}
