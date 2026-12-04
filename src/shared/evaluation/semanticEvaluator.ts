import { reportSubject } from './semanticConcepts.ts';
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

const OBSERVATION_CUE_RE =
  /\b(?:saw|see|seen|look|looks|looking|notice|noticed|observ(?:e|ed|ing)|move|moves|moved|moving|chang(?:e|es|ed|ing)|turn(?:s|ed|ing)?|open(?:s|ed|ing)?|clos(?:e|es|ed|ing)|shut|appear(?:s|ed|ing)?|seem(?:s|ed|ing)?|act(?:s|ed|ing)?|happen(?:s|ed|ing)?|missing|gone|disappear(?:s|ed|ing)?|flicker(?:s|ed|ing)?|glow(?:s|ed|ing)?|pointing\s+(?:at|to|toward|towards|into)|fac(?:e|es|ing)|float(?:s|ed|ing)?|flood(?:s|ed|ing)?|water|writ(?:e|es|ing)|rewrit(?:e|es|ing)|word|words|text|note|message|hand|hands|time|clock|mirror|reflection|shadow|figure|person|someone|duplicate|duplicates|copy|copies|repeat(?:s|ed|ing)?|replac(?:e|es|ed|ing)|still|empty|void|dark|bright|light|lit|wall|floor|room|bedroom|atmosphere|ambience|luminescence|inside|outside|under|underneath|upside|backwards|reverse|tilted|spilled|rotated|spinning|same|frozen|stuck|stopped|moon|bricks?|rain(?:ing)?|sun(?:ny|shine)?|pool|ocean|stars?|power(?:ed)?|unplugged|blanket|sheet|mattress|bulge|stretched|longer|spilling|coffee|predict(?:s|ed|ion)?|date|dates|timestamp|page|pages|hover(?:s|ing)?)\b/;

const SPECIFIC_BEHAVIOR_CONCEPTS = new Set<string>([
  'door_handle_switched',
  'bed_pattern_changes',
  'window_two_moons',
  'tv_rotated_room',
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
  'pillow_returned',
  'moved_position',
  'unobserved',
  'action_reverted',
  'autonomous_state_revert',
  'causal_link',
  'reflection_missing',
  'delayed_reflection',
  'wrong_appearance',
  'figure_behind',
  'mirror_frame_subject',
  'tv_future_or_power',
  'tv_frozen_room',
  'tv_missing_furniture',
  'tv_still_on_when_off',
  'clock_skips_minutes',
  'clock_two_times',
  'watched_condition',
  'wardrobe_void',
  'door_wrong_behavior',
  'window_wrong_behavior',
  'duplicate_or_disappear',
  'shadow_vague',
  'lamp_light_without_power',
  'lamp_opposite_pool',
  'lamp_follows_player',
  'wardrobe_flooded',
  'wardrobe_changing_contents',
  'wardrobe_floating_clothes',
  'door_other_world',
  'door_altered_bedroom',
  'door_brick_wall',
  'window_split_weather',
  'window_inside_outside',
  'window_following_moon',
  'bed_underneath_bump',
  'bed_floating_pillow',
  'bed_impossible_length',
  'desk_endless_page',
  'desk_rewriting_book',
  'desk_impossible_mug',
  'desk_duplicating_mug',
  'chair_watches_player',
  'chair_floating',
  'chair_empty_seat',
  'door_handle_switched',
  'bed_pattern_changes',
  'window_two_moons',
  'tv_rotated_room',
]);

const REFERENCE_TOKENS = new Map(
  ANOMALY_KNOWLEDGE_BASE.map((entry) => [
    entry.anomalyId,
    [entry.canonicalBehavior, ...entry.positiveExamples].map(
      (phrase) =>
        new Set(
          phrase
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((token) => token.length > 2)
        )
    ),
  ])
);

function computeTokenJaccard(
  reportTokens: readonly string[],
  anomalyId: string
): number {
  const reportSet = new Set(reportTokens);
  if (reportSet.size === 0) return 0;

  let best = 0;
  for (const refTokens of REFERENCE_TOKENS.get(anomalyId) ?? []) {
    if (refTokens.size === 0) continue;

    let intersection = 0;
    for (const token of refTokens) {
      if (reportSet.has(token)) {
        intersection += 1;
      }
    }
    const union = reportSet.size + refTokens.size - intersection;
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
  concepts: readonly string[],
  mentionedObjectIds: readonly string[]
): boolean {
  const hasSpecificConcept = concepts.some((c) =>
    SPECIFIC_BEHAVIOR_CONCEPTS.has(c)
  );
  if (hasSpecificConcept) {
    return false;
  }

  const contentTokens = tokens.filter((t) => !/^[.!?;,]$/.test(t));
  if (contentTokens.length <= 2) {
    // Only consider too_vague if it actually mentions an object/observation;
    // pure noise words ("asdfgh", "banana") belong in unrecognizable.
    return (
      mentionedObjectIds.length > 0 ||
      OBSERVATION_CUE_RE.test(normalizedText) ||
      VAGUE_DESCRIPTOR_RE.test(normalizedText)
    );
  }

  // "Off" describes both vague unease and an ordinary power action. An
  // unfamiliar description of switching something off must reach interpretation.
  const descriptors = normalizedText.replace(
    /\b(?:switch(?:ed|ing)?|turn(?:ed|ing)?)\s+(?:\w+\s+){0,3}off\b/g,
    'power action'
  );
  if (VAGUE_DESCRIPTOR_RE.test(descriptors)) {
    return (
      mentionedObjectIds.length > 0 ||
      OBSERVATION_CUE_RE.test(normalizedText) ||
      contentTokens.length <= 5
    );
  }

  return false;
}

function isUnrelatedNonObservation(
  normalizedText: string,
  tokens: readonly string[],
  concepts: readonly string[],
  mentionedObjectIds: readonly string[]
): boolean {
  const hasSpecificConcept = concepts.some((c) =>
    SPECIFIC_BEHAVIOR_CONCEPTS.has(c)
  );
  if (hasSpecificConcept) {
    return false;
  }
  const hasObsCue = OBSERVATION_CUE_RE.test(normalizedText);
  if (mentionedObjectIds.length === 0 && !hasObsCue) {
    return true;
  }
  const contentTokens = tokens.filter((t) => !/^[.!?;,]$/.test(t));
  return contentTokens.length <= 1 && !hasObsCue;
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
  readonly repairedSubject?: string;
};

/**
 * Combines rule-based concept extraction with lexical/semantic proximity
 * scoring, contradiction detection, vagueness detection, and ambiguity checks.
 */
type ReportInput = {
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly text: string;
};
export function evaluateReportSemantics(
  input: ReportInput
): SemanticEvaluationOutput {
  const original = evaluateScopedReport(input);
  if (
    original.result.status === 'matched' ||
    original.result.status === 'partially_matched' ||
    original.result.status === 'contradicted'
  )
    return original;
  const subject = reportSubject(input.text, input.objectId);
  if (subject === input.objectId) return original;
  const alternate = evaluateScopedReport({ ...input, objectId: subject });
  return alternate.result.status === 'matched'
    ? { ...alternate, repairedSubject: subject }
    : original;
}
function evaluateScopedReport(input: ReportInput): SemanticEvaluationOutput {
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
        contradictions: ["This report doesn't describe anything you observed."],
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

  // 4. Explicit wrong-behavior or disconfirmed claims (e.g. frozen clock, missing reflection, wardrobe void)
  // Only apply object-specific misconception rejection when the player actually targeted
  // that object (or mentioned it in a room-level report), never blocking generic unfamiliar phrasing for AI routing.
  const hasFullCandidateMatch = candidates.some(
    (c) => c.missingConcepts.length === 0
  );
  const wrongOrDisconfirmedCandidate = hasFullCandidateMatch
    ? candidates[0]
    : candidates.find((c) => {
        if (
          c.disconfirmingHits.length === 0 &&
          c.wrongBehaviorHits.length === 0
        ) {
          return false;
        }
        if (input.objectId !== 'room') {
          return true;
        }
        const kb = KNOWLEDGE_BY_ANOMALY_ID.get(c.anomalyId);
        return (
          kb !== undefined &&
          kb.primaryObjectIds.some((id) =>
            extraction.mentionedObjectIds.includes(id)
          )
        );
      });
  if (
    wrongOrDisconfirmedCandidate !== undefined &&
    (wrongOrDisconfirmedCandidate.disconfirmingHits.length > 0 ||
      wrongOrDisconfirmedCandidate.wrongBehaviorHits.length > 0)
  ) {
    return {
      needsAiAssistance: false,
      rankedCandidates: candidates,
      result: {
        status:
          wrongOrDisconfirmedCandidate.disconfirmingHits.length > 0
            ? 'contradicted'
            : 'no_supported_match',
        routingCategory: 'clear_rejection',
        rejectionCategory:
          wrongOrDisconfirmedCandidate.disconfirmingHits.length > 0
            ? 'contradicted'
            : 'incorrect_interpretation',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: extraction.concepts,
        missingConcepts: wrongOrDisconfirmedCandidate.missingConcepts,
        contradictions:
          wrongOrDisconfirmedCandidate.disconfirmingHits.length > 0
            ? ['Your report contains conflicting descriptions.']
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

  // 5. Vagueness vs unrelated non-observation check
  if (
    isTooVagueReport(
      extraction.normalizedText,
      extraction.tokens,
      extraction.concepts,
      extraction.mentionedObjectIds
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

  if (
    isUnrelatedNonObservation(
      extraction.normalizedText,
      extraction.tokens,
      extraction.concepts,
      extraction.mentionedObjectIds
    )
  ) {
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
        contradictions: ["This report doesn't describe anything you observed."],
        alternativeInterpretations: [],
        confidence: 0,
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
        ? computeTokenJaccard(extraction.tokens, candidate.anomalyId) * 0.14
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
        OBSERVATION_CUE_RE.test(extraction.normalizedText) ||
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
        rejectionCategory: looksMeaningful
          ? 'not_in_reality'
          : anyCrossObjectHint !== undefined
            ? 'not_in_reality'
            : 'unrecognizable',
        canonicalDeductionId: null,
        matchedAnomalyId: null,
        matchedConcepts: extraction.concepts,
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
