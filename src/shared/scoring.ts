/**
 * Shared, pure, versioned provisional scoring & statistical definitions.
 * Compatible with future Phase 5 server-side authoritative ranked evaluation.
 */
export const SCORE_RULES_VERSION = 'score-v2';
export const SCORE_RULES_VERSION_V1 = 'score-v1';
export const SCORE_SCALE_MAX = 1000;

export type ScoreWeights = {
  readonly version: string;
  readonly correctAnomaly: number;
  readonly correctStable: number;
  readonly confirmedCompound: number;
  readonly partialCompound: number;
  readonly incorrectDeduction: number;
  readonly incorrectStable: number;
  readonly insufficientEvidence: number;
  readonly duplicateDeduction: number;
  readonly missedAnomaly: number;
  readonly noAssessment: number;
};

export const SCORE_WEIGHTS_V1: ScoreWeights = {
  version: SCORE_RULES_VERSION_V1,
  correctAnomaly: 100,
  correctStable: 100,
  confirmedCompound: 100,
  partialCompound: 50,
  incorrectDeduction: -50,
  incorrectStable: -50,
  insufficientEvidence: -50,
  duplicateDeduction: 0,
  missedAnomaly: 0,
  noAssessment: 0,
};

export const SCORE_WEIGHTS: ScoreWeights = {
  version: SCORE_RULES_VERSION,
  correctAnomaly: 100,
  correctStable: 100,
  confirmedCompound: 100,
  partialCompound: 50,
  incorrectDeduction: -20,
  incorrectStable: -20,
  insufficientEvidence: -20,
  duplicateDeduction: 0,
  missedAnomaly: 0,
  noAssessment: 0,
};

export type ScoringBreakdownInput = {
  readonly fullDiscoveries: number;
  readonly partialCompounds: number;
  readonly correctStableRealities: number;
  readonly acceptedDeductionReports?: number;
  readonly incorrectSubmissions: number;
  readonly insufficientEvidenceSubmissions: number;
  readonly incorrectStableRealities: number;
  readonly maxPossibleOpportunities: number;
  readonly technicalFailures?: number;
};

export type SimplifiedResultsMetrics = {
  readonly scoringVersion: string;
  readonly rawPoints: number;
  readonly maxRawPoints: number;
  readonly provisionalScore: number;
  readonly accuracyPercent: number | null;
  readonly correctDeductions: number;
  readonly incorrectDeductions: number;
  readonly missedAnomalies: number;
  readonly pendingTechnicalEvaluations: number;
};

/**
 * Computes raw and normalized 0..1000 provisional score plus the core
 * player-facing primary metrics.
 *
 * - Points award unique discoveries (+100 full / confirmed compound / correct stable,
 *   +50 partial compound capped at 100 max per compound anomaly).
 * - Evaluable correct deductions = (acceptedDeductionReports ?? fullDiscoveries + partialCompounds) + correctStableRealities
 * - Evaluable incorrect deductions = incorrectSubmissions + insufficientEvidenceSubmissions + incorrectStableRealities
 * - Duplicates contribute 0 points and do not inflate accuracy or correctDeductions.
 * - Missed anomalies incur 0 penalty and do not count as incorrect submissions.
 * - Technical evaluator failures are excluded from score penalties and accuracy until resolved.
 * - When zero evaluable submissions exist, accuracyPercent is `null` rather than 100%.
 */
export function computeProvisionalMetrics(
  input: ScoringBreakdownInput,
  missedAnomalies: number,
  weights: ScoreWeights = SCORE_WEIGHTS
): SimplifiedResultsMetrics {
  const positivePoints =
    input.fullDiscoveries * weights.correctAnomaly +
    input.partialCompounds * weights.partialCompound +
    input.correctStableRealities * weights.correctStable;

  const penaltyPoints =
    input.incorrectSubmissions * weights.incorrectDeduction +
    input.insufficientEvidenceSubmissions * weights.insufficientEvidence +
    input.incorrectStableRealities * weights.incorrectStable;

  const rawPoints = positivePoints + penaltyPoints;
  const maxRawPoints =
    Math.max(0, input.maxPossibleOpportunities) * weights.correctAnomaly;

  const normalized =
    maxRawPoints > 0
      ? Math.round((rawPoints / maxRawPoints) * SCORE_SCALE_MAX)
      : rawPoints > 0
        ? SCORE_SCALE_MAX
        : 0;
  const provisionalScore = Math.max(0, Math.min(SCORE_SCALE_MAX, normalized));

  const correctDeductions =
    (input.acceptedDeductionReports ??
      input.fullDiscoveries + input.partialCompounds) +
    input.correctStableRealities;
  const incorrectDeductions =
    input.incorrectSubmissions +
    input.insufficientEvidenceSubmissions +
    input.incorrectStableRealities;

  const totalEvaluable = correctDeductions + incorrectDeductions;
  const accuracyPercent =
    totalEvaluable === 0
      ? null
      : Math.round((correctDeductions / totalEvaluable) * 100);

  return {
    scoringVersion: weights.version,
    rawPoints,
    maxRawPoints,
    provisionalScore,
    accuracyPercent,
    correctDeductions,
    incorrectDeductions,
    missedAnomalies,
    pendingTechnicalEvaluations: input.technicalFailures ?? 0,
  };
}
