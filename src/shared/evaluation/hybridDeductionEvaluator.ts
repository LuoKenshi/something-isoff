import {
  ANOMALY_KNOWLEDGE_BASE,
  KNOWLEDGE_BY_ANOMALY_ID,
} from './anomalyKnowledgeBase.ts';
import {
  buildAiEvaluationRequest,
  NullAiEvaluationProvider,
  validateAiEvaluationResponse,
} from './aiEvaluationProvider.ts';
import type {
  AiEvaluationProvider,
  LanguageEvaluationResult,
  RejectionReasonCategory,
} from './naturalLanguageTypes.ts';
import { isSupportedCandidate } from './ruleBasedEvaluator.ts';
import {
  evaluateReportSemantics,
  type SemanticEvaluationOutput,
} from './semanticEvaluator.ts';

export type EvidenceSnapshotEntry = {
  readonly anomalyId: string;
  readonly deductionId: string;
  readonly observable: boolean;
  readonly active?: boolean;
  readonly linkedObjectIds?: readonly string[];
};

export type RealityEvidenceSnapshot = {
  readonly isAnomalousReality: boolean;
  readonly activeAnomalies: readonly EvidenceSnapshotEntry[];
};

export type HybridDeductionOutcome =
  | 'full'
  | 'partial_compound'
  | 'incorrect'
  | 'insufficient_evidence'
  | 'too_vague'
  | 'contradicted'
  | 'technical_failure';

export type HybridDeductionEvaluation = {
  readonly languageResult: LanguageEvaluationResult;
  readonly outcome: HybridDeductionOutcome;
  readonly matchedAnomalyId: string | null;
  readonly canonicalDeductionId: string | null;
  readonly matchedSymptomTag?: string | null;
  readonly rejectionCategory?: RejectionReasonCategory;
  readonly evaluationState:
    'evaluated' | 'fallback_deterministic' | 'pending_retry';
  readonly failureReason?: string;
  readonly groundedExplanation: string;
};

const ALL_KB_ANOMALY_IDS = new Set<string>(
  ANOMALY_KNOWLEDGE_BASE.map((entry) => entry.anomalyId)
);

const OBJECT_DISPLAY_NOUN: Readonly<Record<string, string>> = {
  mirror: 'mirror',
  clock: 'clock',
  television: 'television',
  lamp: 'lamp',
  wardrobe: 'wardrobe',
  door: 'door',
  window: 'window',
  bed: 'bed',
  desk: 'desk',
  chair: 'chair',
  notebook: 'notebook',
  room: 'room',
};

function resolveDisplayObjectNoun(
  reportedObjectId: string,
  matchedConcepts: readonly string[]
): string {
  if (reportedObjectId === 'bed' && matchedConcepts.includes('note_subject')) {
    return 'bed';
  }
  return OBJECT_DISPLAY_NOUN[reportedObjectId] ?? 'room';
}

function buildTooVagueExplanation(
  reportedObjectId: string,
  matchedConcepts: readonly string[]
): string {
  const noun = resolveDisplayObjectNoun(reportedObjectId, matchedConcepts);
  return `Tell us what was unusual about the ${noun}.`;
}

function buildDidNotOccurExplanation(
  reportedObjectId: string,
  matchedConcepts: readonly string[]
): string {
  if (matchedConcepts.includes('pillow_returned')) {
    return 'The pillow did not replace itself in this reality.';
  }
  if (
    reportedObjectId === 'chair' &&
    matchedConcepts.includes('moved_position')
  ) {
    return 'The chair did not move on its own in this reality.';
  }
  if (
    reportedObjectId === 'clock' &&
    matchedConcepts.includes('time_backward')
  ) {
    return 'The clock did not run backwards in this reality.';
  }
  if (
    reportedObjectId === 'mirror' &&
    (matchedConcepts.includes('independent_action') ||
      matchedConcepts.includes('not_copying'))
  ) {
    return 'Your reflection did not move independently in this reality.';
  }
  if (
    reportedObjectId === 'wardrobe' &&
    matchedConcepts.includes('wardrobe_void')
  ) {
    return 'The wardrobe did not open into an empty space in this reality.';
  }
  const noun = resolveDisplayObjectNoun(reportedObjectId, matchedConcepts);
  if (noun !== 'room') {
    return `That did not happen with the ${noun} in this reality.`;
  }
  return 'That did not happen in this reality.';
}

function buildIncorrectInterpretationExplanation(
  evidence: RealityEvidenceSnapshot,
  reportedObjectId: string,
  matchedConcepts: readonly string[]
): string {
  const actualOnSelected = evidence.activeAnomalies.find((item) => {
    const kb = KNOWLEDGE_BY_ANOMALY_ID.get(item.anomalyId);
    return (
      kb !== undefined &&
      (kb.primaryObjectIds.includes(reportedObjectId) ||
        (kb.optionalLinkedObjectIds?.includes(reportedObjectId) ?? false))
    );
  });

  if (actualOnSelected !== undefined) {
    if (
      actualOnSelected.anomalyId === 'A05' &&
      matchedConcepts.includes('wardrobe_void')
    ) {
      return 'The wardrobe contained smaller copies of itself, not an empty space.';
    }
    return `The change described does not match the recorded behaviour of the ${resolveDisplayObjectNoun(reportedObjectId, matchedConcepts)}.`;
  }
  return 'We could not identify that change. Describe what the object did differently.';
}

function mapLanguageResultToEvidenceOutcome(
  languageResult: LanguageEvaluationResult,
  evidence: RealityEvidenceSnapshot,
  reportedObjectId: string
): Omit<HybridDeductionEvaluation, 'evaluationState' | 'failureReason'> {
  if (
    reportedObjectId === 'bed' &&
    languageResult.matchedConcepts.includes('note_subject') &&
    !languageResult.matchedConcepts.includes('note_changes') &&
    languageResult.matchedAnomalyId !== 'A08' &&
    evidence.activeAnomalies.some(
      (entry) => entry.anomalyId === 'A08' && entry.observable
    )
  ) {
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'incomplete_observation',
      groundedExplanation:
        'You found the note, but its changing message was the unusual part.',
    };
  }
  if (languageResult.status === 'too_vague') {
    return {
      languageResult,
      outcome: 'too_vague',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'too_vague',
      groundedExplanation: buildTooVagueExplanation(
        reportedObjectId,
        languageResult.matchedConcepts
      ),
    };
  }

  if (languageResult.status === 'contradicted') {
    return {
      languageResult,
      outcome: 'contradicted',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'contradicted',
      groundedExplanation: 'Your report contains conflicting descriptions.',
    };
  }

  if (
    languageResult.canonicalDeductionId === null ||
    languageResult.status === 'ambiguous' ||
    languageResult.status === 'no_supported_match'
  ) {
    if (
      languageResult.rejectionCategory === 'incomplete_observation' ||
      languageResult.status === 'ambiguous'
    ) {
      return {
        languageResult,
        outcome: 'incorrect',
        matchedAnomalyId: null,
        canonicalDeductionId: null,
        rejectionCategory: 'incomplete_observation',
        groundedExplanation: languageResult.missingConcepts.includes(
          'watched_condition'
        )
          ? 'You described the clock stopping. What were you doing when it stopped or started again?'
          : 'More than one change fits this description. What else did you notice?',
      };
    }
    if (
      languageResult.rejectionCategory === 'incorrect_interpretation' &&
      languageResult.routingCategory === 'clear_rejection'
    ) {
      return {
        languageResult,
        outcome: 'incorrect',
        matchedAnomalyId: null,
        canonicalDeductionId: null,
        rejectionCategory: 'incorrect_interpretation',
        groundedExplanation: languageResult.deniedConcepts?.length
          ? 'Your report rules out a change. What did you see happen instead?'
          : buildIncorrectInterpretationExplanation(
              evidence,
              reportedObjectId,
              languageResult.matchedConcepts
            ),
      };
    }

    const isUnrecognizable =
      languageResult.routingCategory === 'gibberish_or_abusive' ||
      languageResult.rejectionCategory === 'unrecognizable';
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: isUnrecognizable
        ? 'unrecognizable'
        : 'incorrect_interpretation',
      groundedExplanation: isUnrecognizable
        ? "This report doesn't describe anything you observed."
        : 'We could not identify that change. Describe what the object did differently.',
    };
  }

  if (!evidence.isAnomalousReality || evidence.activeAnomalies.length === 0) {
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'not_in_reality',
      groundedExplanation: buildDidNotOccurExplanation(
        reportedObjectId,
        languageResult.matchedConcepts
      ),
    };
  }

  const candidateId = languageResult.canonicalDeductionId;
  const activeMatch = evidence.activeAnomalies.find(
    (item) =>
      item.deductionId === candidateId ||
      (languageResult.matchedAnomalyId !== null &&
        item.anomalyId === languageResult.matchedAnomalyId)
  );

  // Special case: active compound A12 with clock:running-backwards partial report
  const compoundA12 = evidence.activeAnomalies.find(
    (item) => item.anomalyId === 'A12'
  );
  const isPartialClockOnA12 =
    compoundA12 !== undefined && candidateId === 'clock:running-backwards';

  const resolvedActive =
    activeMatch ?? (isPartialClockOnA12 ? compoundA12 : undefined);
  if (resolvedActive === undefined) {
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'not_in_reality',
      groundedExplanation: buildDidNotOccurExplanation(
        reportedObjectId,
        languageResult.matchedConcepts
      ),
    };
  }

  const kb = KNOWLEDGE_BY_ANOMALY_ID.get(resolvedActive.anomalyId);
  const objectMatchesTarget =
    reportedObjectId === 'room' ||
    kb === undefined ||
    kb.primaryObjectIds.includes(reportedObjectId) ||
    (kb.optionalLinkedObjectIds?.includes(reportedObjectId) ?? false);

  if (!objectMatchesTarget) {
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'not_in_reality',
      groundedExplanation: buildDidNotOccurExplanation(
        reportedObjectId,
        languageResult.matchedConcepts
      ),
    };
  }

  const isPartialCompound =
    (resolvedActive.anomalyId === 'A12' &&
      (languageResult.partialCompoundOnly || isPartialClockOnA12)) ||
    languageResult.status === 'partially_matched';

  // Independent gameplay evidence gate:
  // Partial clock-backwards on A12 is observable as soon as A12 is active (clock reversing);
  // auto-reverts and full causal compound require time-infection revert evidence (observable).
  const hasRequiredEvidence = isPartialClockOnA12
    ? resolvedActive.observable || resolvedActive.active === true
    : resolvedActive.observable;

  if (!hasRequiredEvidence) {
    return {
      languageResult,
      outcome: 'insufficient_evidence',
      matchedAnomalyId: resolvedActive.anomalyId,
      canonicalDeductionId: candidateId,
      rejectionCategory: 'insufficient_evidence',
      groundedExplanation:
        'The game did not record this behaviour during your investigation.',
    };
  }

  if (isPartialCompound) {
    const partialMsg = isPartialClockOnA12
      ? 'You identified the reversed clock behaviour. Reversed time was also causing other objects to undo your actions.'
      : 'You noticed an object reverting on its own. Reversed time was also causing your actions on the lamp and wardrobe to undo themselves.';
    return {
      languageResult,
      outcome: 'partial_compound',
      matchedAnomalyId: resolvedActive.anomalyId,
      canonicalDeductionId: candidateId,
      matchedSymptomTag:
        languageResult.matchedSymptomTag ??
        (isPartialClockOnA12 ? 'clock-backward' : 'auto-revert'),
      groundedExplanation: partialMsg,
    };
  }

  return {
    languageResult,
    outcome: 'full',
    matchedAnomalyId: resolvedActive.anomalyId,
    canonicalDeductionId: resolvedActive.deductionId,
    matchedSymptomTag: languageResult.matchedSymptomTag ?? 'full',
    groundedExplanation:
      kb?.playerExplanation ??
      'Accurate deduction supported by direct observation.',
  };
}

/**
 * Fast synchronous deterministic evaluation pipeline + evidence verification.
 */
function evaluateSupportedCandidates(
  semantic: SemanticEvaluationOutput,
  evidence: RealityEvidenceSnapshot,
  objectId: string
): Omit<HybridDeductionEvaluation, 'evaluationState' | 'failureReason'> {
  const first = mapLanguageResultToEvidenceOutcome(
    semantic.result,
    evidence,
    objectId
  );
  if (
    first.outcome === 'full' ||
    first.outcome === 'partial_compound' ||
    !['matched', 'partially_matched', 'ambiguous'].includes(
      semantic.result.status
    ) ||
    semantic.result.contradictions.length > 0
  )
    return first;

  // Candidates are extracted WITHOUT the reality answer key. Evidence can only
  // select among complete, non-contradicted readings already supported by words.
  // It cannot fill a missing concept, rescue vague text or expand object scope.
  const supported = semantic.rankedCandidates.filter(
    (candidate) => isSupportedCandidate(candidate) && candidate.score >= 0.65
  );
  const alternatives = supported
    .map((candidate) => {
      const language: LanguageEvaluationResult = {
        ...semantic.result,
        status:
          candidate.matchType === 'partial' ? 'partially_matched' : 'matched',
        canonicalDeductionId: candidate.canonicalDeductionId,
        matchedAnomalyId: candidate.anomalyId,
        matchedConcepts: candidate.matchedConcepts,
        matchedSymptomTag: candidate.symptomTag ?? null,
        partialCompoundOnly: candidate.matchType === 'partial',
        confidence: candidate.score,
      };
      return mapLanguageResultToEvidenceOutcome(language, evidence, objectId);
    })
    .filter(
      (result) =>
        result.outcome === 'full' || result.outcome === 'partial_compound'
    );
  const distinct = new Map(
    alternatives.map((result) => [result.matchedAnomalyId, result])
  );
  // Multiple independently credited anomalies are still an ambiguous report.
  return distinct.size === 1 ? ([...distinct.values()][0] ?? first) : first;
}

export function evaluateHybridReportSync(input: {
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly text: string;
  readonly evidence: RealityEvidenceSnapshot;
}): HybridDeductionEvaluation {
  const semantic = evaluateReportSemantics({
    objectId: input.objectId,
    ...(input.additionalObjectIds !== undefined
      ? { additionalObjectIds: input.additionalObjectIds }
      : {}),
    text: input.text,
  });
  if (semantic.repairedSubject)
    input = { ...input, objectId: semantic.repairedSubject };

  const mapped = evaluateSupportedCandidates(
    semantic,
    input.evidence,
    input.objectId
  );

  return {
    ...mapped,
    evaluationState: 'evaluated',
  };
}

/**
 * Full hybrid pipeline supporting optional external AI assistance with strict
 * schema validation, spoiler isolation, and safe deterministic fallback on outages.
 */
export async function evaluateHybridReportAsync(input: {
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly text: string;
  readonly evidence: RealityEvidenceSnapshot;
  readonly aiProvider?: AiEvaluationProvider;
}): Promise<HybridDeductionEvaluation> {
  const semantic = evaluateReportSemantics({
    objectId: input.objectId,
    ...(input.additionalObjectIds !== undefined
      ? { additionalObjectIds: input.additionalObjectIds }
      : {}),
    text: input.text,
  });
  if (semantic.repairedSubject)
    input = { ...input, objectId: semantic.repairedSubject };

  const provider = input.aiProvider ?? new NullAiEvaluationProvider();
  if (!semantic.needsAiAssistance || !provider.isAvailable()) {
    const mapped = evaluateSupportedCandidates(
      semantic,
      input.evidence,
      input.objectId
    );
    return {
      ...mapped,
      evaluationState: semantic.needsAiAssistance
        ? 'fallback_deterministic'
        : 'evaluated',
    };
  }

  try {
    const request = buildAiEvaluationRequest({
      objectId: input.objectId,
      ...(input.additionalObjectIds !== undefined
        ? { additionalObjectIds: input.additionalObjectIds }
        : {}),
      reportText: input.text,
    });
    const rawResponse = await provider.evaluateAmbiguousReport(request);
    const validated = validateAiEvaluationResponse(
      rawResponse,
      ALL_KB_ANOMALY_IDS
    );

    if (validated === null)
      throw new Error('AI provider returned invalid schema.');

    const aiLanguageResult: LanguageEvaluationResult = {
      status:
        validated.semanticStatus === 'matched'
          ? 'matched'
          : validated.semanticStatus === 'partially_matched'
            ? 'partially_matched'
            : validated.semanticStatus === 'contradicted'
              ? 'contradicted'
              : validated.semanticStatus === 'too_vague'
                ? 'too_vague'
                : 'no_supported_match',
      canonicalDeductionId: validated.candidateDeductionId,
      matchedAnomalyId: validated.candidateAnomalyId,
      matchedSymptomTag:
        KNOWLEDGE_BY_ANOMALY_ID.get(
          validated.candidateAnomalyId ?? ''
        )?.matchRules.find(
          (rule) => rule.canonicalDeductionId === validated.candidateDeductionId
        )?.symptomTag ?? null,
      matchedConcepts: semantic.result.matchedConcepts,
      missingConcepts: semantic.result.missingConcepts,
      contradictions: validated.contradiction
        ? [validated.briefExplanation]
        : [],
      alternativeInterpretations: semantic.result.alternativeInterpretations,
      confidence: validated.confidence,
      method: 'ai-assisted',
      evaluatorVersion: semantic.result.evaluatorVersion,
      partialCompoundOnly: validated.semanticStatus === 'partially_matched',
      inferredAdditionalObjectIds: semantic.result.inferredAdditionalObjectIds,
    };

    const mapped = mapLanguageResultToEvidenceOutcome(
      aiLanguageResult,
      input.evidence,
      input.objectId
    );
    return {
      ...mapped,
      evaluationState: 'evaluated',
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'AI evaluation service unavailable.';
    return {
      languageResult: semantic.result,
      outcome: 'technical_failure',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      rejectionCategory: 'technical_failure',
      evaluationState: 'pending_retry',
      failureReason: msg,
      groundedExplanation:
        'Evaluation service could not complete this request and will not penalise your score.',
    };
  }
}
