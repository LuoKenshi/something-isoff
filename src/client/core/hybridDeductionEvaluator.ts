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
} from './naturalLanguageTypes.ts';
import { evaluateReportSemantics } from './semanticEvaluator.ts';

export type EvidenceSnapshotEntry = {
  readonly anomalyId: string;
  readonly deductionId: string;
  readonly observable: boolean;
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
  | 'contradicted';

export type HybridDeductionEvaluation = {
  readonly languageResult: LanguageEvaluationResult;
  readonly outcome: HybridDeductionOutcome;
  readonly matchedAnomalyId: string | null;
  readonly canonicalDeductionId: string | null;
  readonly evaluationState:
    'evaluated' | 'fallback_deterministic' | 'pending_retry';
  readonly failureReason?: string;
  readonly groundedExplanation: string;
};

const ALL_KB_ANOMALY_IDS = new Set<string>(
  ANOMALY_KNOWLEDGE_BASE.map((entry) => entry.anomalyId)
);

function mapLanguageResultToEvidenceOutcome(
  languageResult: LanguageEvaluationResult,
  evidence: RealityEvidenceSnapshot,
  reportedObjectId: string
): Omit<HybridDeductionEvaluation, 'evaluationState' | 'failureReason'> {
  if (languageResult.status === 'too_vague') {
    return {
      languageResult,
      outcome: 'too_vague',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      groundedExplanation:
        'Description was too vague. Specify which object behaved unexpectedly and what exactly happened.',
    };
  }

  if (languageResult.status === 'contradicted') {
    return {
      languageResult,
      outcome: 'contradicted',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      groundedExplanation:
        languageResult.contradictions[0] ??
        'The description contradicted itself or described an opposite behavior.',
    };
  }

  if (
    languageResult.canonicalDeductionId === null ||
    languageResult.status === 'ambiguous' ||
    languageResult.status === 'no_supported_match'
  ) {
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      groundedExplanation:
        'This description did not correspond to an active anomaly observed in this reality.',
    };
  }

  if (!evidence.isAnomalousReality || evidence.activeAnomalies.length === 0) {
    return {
      languageResult,
      outcome: 'incorrect',
      matchedAnomalyId: null,
      canonicalDeductionId: null,
      groundedExplanation:
        'No anomaly was actually occurring in this reality; the room was stable.',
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
      groundedExplanation: 'That phenomenon was not active in this reality.',
    };
  }

  // Independent gameplay evidence gate: must have observed/triggered it
  if (!resolvedActive.observable) {
    return {
      languageResult,
      outcome: 'insufficient_evidence',
      matchedAnomalyId: resolvedActive.anomalyId,
      canonicalDeductionId: candidateId,
      groundedExplanation:
        'Insufficient direct evidence gathered before locking in this deduction.',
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
      groundedExplanation:
        'The selected object did not exhibit the anomaly described.',
    };
  }

  const isPartialCompound =
    (resolvedActive.anomalyId === 'A12' &&
      (languageResult.partialCompoundOnly || isPartialClockOnA12)) ||
    languageResult.status === 'partially_matched';

  if (isPartialCompound) {
    return {
      languageResult,
      outcome: 'partial_compound',
      matchedAnomalyId: resolvedActive.anomalyId,
      canonicalDeductionId: candidateId,
      groundedExplanation:
        'You identified part of the time-infection anomaly, without linking all affected objects.',
    };
  }

  return {
    languageResult,
    outcome: 'full',
    matchedAnomalyId: resolvedActive.anomalyId,
    canonicalDeductionId: resolvedActive.deductionId,
    groundedExplanation:
      kb?.playerExplanation ??
      'Accurate deduction supported by direct observation.',
  };
}

/**
 * Fast synchronous deterministic evaluation pipeline + evidence verification.
 */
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

  const mapped = mapLanguageResultToEvidenceOutcome(
    semantic.result,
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

  const provider = input.aiProvider ?? new NullAiEvaluationProvider();
  if (!semantic.needsAiAssistance || !provider.isAvailable()) {
    const mapped = mapLanguageResultToEvidenceOutcome(
      semantic.result,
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

    if (validated === null) {
      const mapped = mapLanguageResultToEvidenceOutcome(
        semantic.result,
        input.evidence,
        input.objectId
      );
      return {
        ...mapped,
        evaluationState: 'fallback_deterministic',
        failureReason: 'AI provider returned invalid schema.',
      };
    }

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
    const mapped = mapLanguageResultToEvidenceOutcome(
      semantic.result,
      input.evidence,
      input.objectId
    );
    return {
      ...mapped,
      evaluationState: 'pending_retry',
      failureReason:
        err instanceof Error
          ? err.message
          : 'AI evaluation service unavailable.',
    };
  }
}
