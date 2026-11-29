import type { DailyChallengeIdentity } from '../../shared/challenge.ts';
import type { SimplifiedResultsMetrics } from '../../shared/scoring.ts';
import type {
  AnomalyRuntimeSnapshot,
  ScenarioManifest,
} from './anomalyTypes.ts';
import type { DeductionValidationStatus } from './deduction.ts';
import type { RejectionReasonCategory } from './naturalLanguageTypes.ts';

export type SessionState =
  | 'ready'
  | 'tutorial'
  | 'orientation'
  | 'investigating'
  | 'reviewing_deductions'
  | 'finalizing_deductions'
  | 'reality_transition'
  | 'completed'
  | 'abandoned';

export type SessionMode = 'standard' | 'tutorial' | 'practice';

export type TutorialConfig = {
  readonly enabled: boolean;
  readonly anomalyId: string;
  readonly skipAllowed: boolean;
};

export type RealityConfig = {
  readonly index: number;
  readonly label: string;
  readonly scenario: ScenarioManifest;
  readonly durationSeconds: number;
};

export type SessionManifest = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly mode: SessionMode;
  readonly environmentId: string;
  readonly seed: string;
  readonly rulesVersion: string;
  readonly preparationUntimed?: boolean;
  readonly orientationDurationSeconds: number;
  readonly finalizingDurationSeconds?: number;
  readonly transitionDurationSeconds: number;
  readonly realities: readonly RealityConfig[];
  readonly maxDeductionsPerReality: number;
  readonly timingEnabled: boolean;
  readonly allowDeveloperControls: boolean;
  readonly reducedMotionDefault?: boolean;
  readonly tutorial?: TutorialConfig;
  readonly dailyIdentity?: DailyChallengeIdentity;
};

export type DraftDeduction = {
  readonly id: string;
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly reportText: string;
  readonly normalizedText?: string;
  readonly deductionId: string;
  readonly linkedObjectId?: string;
  readonly createdAtSeconds: number;
  readonly updatedAtSeconds: number;
};

export type AssessmentKind = 'deductions' | 'stable' | 'none';

export type StableDeclarationOutcome =
  'not-applicable' | 'correct-stable' | 'incorrect-stable' | 'none-submitted';

export type LockedDeductionOutcome = {
  readonly draftId: string;
  readonly objectId: string;
  readonly objectLabel: string;
  readonly additionalObjectIds?: readonly string[];
  readonly reportText: string;
  readonly deductionId: string;
  readonly deductionLabel: string;
  readonly linkedObjectId?: string;
  readonly status: DeductionValidationStatus;
  readonly matchedAnomalyId: string | null;
  readonly feedbackMessage: string;
  readonly rejectionCategory?: RejectionReasonCategory;
  readonly suppressedDuplicateCredit: boolean;
  readonly evaluationMethod?:
    'deterministic' | 'ai-assisted' | 'deterministic-fallback';
  readonly evaluationState?:
    'evaluated' | 'fallback_deterministic' | 'pending_retry';
};

export type RealityAnomalyBreakdown = {
  readonly anomalyId: string;
  readonly internalName: string;
  readonly symptomSummary: string;
  readonly lifecycleAtSubmission: AnomalyRuntimeSnapshot['lifecycle'];
  readonly symptomVisibleAtSubmission: boolean;
  readonly discovered: boolean;
  readonly rejectedForInsufficientEvidence: boolean;
  readonly partialCompoundOnly: boolean;
};

export type RealityEvaluationResult = {
  readonly realityIndex: number;
  readonly realityNumber: number;
  readonly realityLabel: string;
  readonly scenario: ScenarioManifest;
  readonly durationUsedSeconds: number;
  readonly timedOut: boolean;
  readonly assessmentKind: AssessmentKind;
  readonly declaredStable: boolean;
  readonly stableOutcome: StableDeclarationOutcome;
  readonly wasActuallyStable: boolean;
  readonly lockedDeductions: readonly LockedDeductionOutcome[];
  readonly anomalyBreakdown: readonly RealityAnomalyBreakdown[];
  readonly correctDeductionCount: number;
  readonly discoveredCount: number;
  readonly partialCompoundCount: number;
  readonly confirmedCompoundCount: number;
  readonly incorrectCount: number;
  readonly insufficientEvidenceCount: number;
  readonly missedCount: number;
};

export type SessionEvaluationSummary = {
  readonly sessionId: string;
  readonly sessionLabel: string;
  readonly mode: SessionMode;
  readonly status: 'completed' | 'abandoned';
  readonly realitiesCompleted: number;
  readonly totalRealities: number;
  readonly totalInvestigationSeconds: number;
  readonly correctDiscoveries: number;
  readonly incorrectDeductions: number;
  readonly insufficientEvidenceDeductions: number;
  readonly partialCompounds: number;
  readonly confirmedCompounds: number;
  readonly missedAnomalies: number;
  readonly correctStableDeclarations: number;
  readonly incorrectStableDeclarations: number;
  readonly noAssessmentCount: number;
  readonly accuracyPercent: number;
  readonly provisionalMetrics: SimplifiedResultsMetrics;
  readonly realityResults: readonly RealityEvaluationResult[];
};

export type SessionSnapshot = {
  readonly state: SessionState;
  readonly manifestId: string;
  readonly sessionLabel: string;
  readonly mode: SessionMode;
  readonly currentRealityIndex: number;
  readonly totalRealities: number;
  readonly currentScenario: ScenarioManifest;
  readonly orientationRemainingSeconds: number | null;
  readonly realityRemainingSeconds: number | null;
  readonly finalizingRemainingSeconds: number;
  readonly realityElapsedSeconds: number;
  readonly totalInvestigationSeconds: number;
  readonly transitionRemainingSeconds: number;
  readonly paused: boolean;
  readonly draftCount: number;
  readonly maxDeductionsPerReality: number;
  readonly declaredStable: boolean;
  readonly completedRealitiesCount: number;
};

export type SessionActionResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };
