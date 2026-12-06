import type { StructuredObservation } from './structuredObservation.ts';

export const MAX_REPORT_LENGTH = 300;
export const EVALUATOR_VERSION = 'nl-eval-v4';

export type LanguageMatchOutcome =
  | 'matched'
  | 'partially_matched'
  | 'contradicted'
  | 'too_vague'
  | 'ambiguous'
  | 'no_supported_match';

export type HybridRoutingCategory =
  | 'clear_match'
  | 'clear_rejection'
  | 'potentially_meaningful_unmatched'
  | 'ambiguous'
  | 'gibberish_or_abusive';

export type RejectionReasonCategory =
  | 'too_vague'
  | 'incomplete_observation'
  | 'not_in_reality'
  | 'incorrect_interpretation'
  | 'insufficient_evidence'
  | 'unrecognizable'
  | 'contradicted'
  | 'duplicate'
  | 'technical_failure';

export type SemanticExtractionResult = {
  readonly observation?: StructuredObservation;
  readonly sanitizedText: string;
  readonly normalizedText: string;
  readonly tokens: readonly string[];
  readonly concepts: readonly string[];
  readonly negatedConcepts: readonly string[];
  readonly contradictionReasons: readonly string[];
  readonly mentionedObjectIds: readonly string[];
  readonly isAdversarialOrNoise: boolean;
  readonly unrelatedAnomalyClaimCount: number;
  readonly resolvedObjectContext: boolean;
};

export type KnowledgeConceptRequirement = {
  /** Player report must contain at least one concept from each listed group. */
  readonly anyOfGroups: readonly (readonly string[])[];
  readonly canonicalDeductionId: string;
  readonly matchType: 'full' | 'partial';
  readonly partialReason?: string;
  readonly symptomTag?: string;
};

export type AnomalyKnowledgeEntry = {
  readonly anomalyId: string;
  readonly knowledgeVersion: string;
  readonly primaryObjectIds: readonly string[];
  readonly optionalLinkedObjectIds?: readonly string[];
  readonly canonicalBehavior: string;
  readonly playerExplanation: string;
  readonly observableEvidenceSummary: string;
  readonly isCompound?: boolean;
  /** Primary matching rules evaluated in priority order (e.g. full compound before partial). */
  readonly matchRules: readonly KnowledgeConceptRequirement[];
  /** Supporting concepts boosting confidence without being strictly mandatory. */
  readonly supportingConcepts: readonly string[];
  /** Concepts that actively contradict or confuse this anomaly (e.g. frozen clock vs backwards clock). */
  readonly disconfirmingConcepts: readonly string[];
  /** Concepts that indicate an incorrect confusion on the same object. */
  readonly wrongBehaviorConcepts: readonly string[];
  /** Authored positive phrasing examples (stored in KB for docs/AI context, never shown to players). */
  readonly positiveExamples: readonly string[];
  /** Authored negative / disconfirming phrasing examples. */
  readonly negativeExamples: readonly string[];
};

export type AlternativeInterpretation = {
  readonly anomalyId: string;
  readonly deductionId: string;
  readonly score: number;
};

export type LanguageEvaluationResult = {
  readonly status: LanguageMatchOutcome;
  readonly routingCategory?: HybridRoutingCategory;
  readonly deniedConcepts?: readonly string[];
  readonly rejectionCategory?: RejectionReasonCategory;
  readonly canonicalDeductionId: string | null;
  readonly matchedAnomalyId: string | null;
  readonly matchedSymptomTag?: string | null;
  readonly matchedConcepts: readonly string[];
  readonly missingConcepts: readonly string[];
  readonly contradictions: readonly string[];
  readonly alternativeInterpretations: readonly AlternativeInterpretation[];
  readonly confidence: number;
  readonly method: 'deterministic' | 'ai-assisted' | 'deterministic-fallback';
  readonly evaluatorVersion: string;
  readonly partialCompoundOnly: boolean;
  readonly inferredAdditionalObjectIds: readonly string[];
};

export type AiEvaluationRequest = {
  readonly objectId: string;
  readonly additionalObjectIds: readonly string[];
  readonly sanitizedReportText: string;
  readonly relevantAnomalies: readonly {
    readonly anomalyId: string;
    readonly canonicalDeductionId: string;
    readonly canonicalBehavior: string;
    readonly requiredConceptsSummary: string;
  }[];
};

export type AiEvaluationResponse = {
  readonly candidateAnomalyId: string | null;
  readonly candidateDeductionId: string | null;
  readonly semanticStatus:
    | 'matched'
    | 'partially_matched'
    | 'contradicted'
    | 'too_vague'
    | 'no_supported_match';
  readonly contradiction: boolean;
  readonly confidence: number;
  readonly briefExplanation: string;
};

export type AiEvaluationProvider = {
  readonly providerId: string;
  readonly isAvailable: () => boolean;
  evaluateAmbiguousReport: (
    request: AiEvaluationRequest
  ) => Promise<AiEvaluationResponse>;
};
