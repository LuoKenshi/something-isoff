/**
 * Shared, pure, versioned provisional scoring & statistical definitions.
 * Compatible with future Phase 5 server-side authoritative ranked evaluation.
 */
export const SCORE_RULES_VERSION = 'score-v1';
export const SCORE_SCALE_MAX = 1000;

export const SCORE_WEIGHTS = {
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
} as const;

export type ScoringBreakdownInput = {
  readonly fullDiscoveries: number;
  readonly partialCompounds: number;
  readonly correctStableRealities: number;
  readonly incorrectSubmissions: number;
  readonly insufficientEvidenceSubmissions: number;
  readonly incorrectStableRealities: number;
  readonly maxPossibleOpportunities: number;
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
};

/**
 * Computes raw and normalized 0..1000 provisional score plus the six
 * approved player-facing primary metrics.
 *
 * - Evaluable correct deductions = fullDiscoveries + partialCompounds + correctStableRealities
 * - Evaluable incorrect deductions = incorrectSubmissions + insufficientEvidenceSubmissions + incorrectStableRealities
 * - Duplicates contribute 0 points and do not inflate accuracy.
 * - Compound anomalies never exceed 100 pts total (partial + confirmed never yields 150).
 * - When zero evaluable submissions exist, accuracyPercent is `null` rather than 100%.
 */
export function computeProvisionalMetrics(
  input: ScoringBreakdownInput,
  missedAnomalies: number
): SimplifiedResultsMetrics {
  const positivePoints =
    input.fullDiscoveries * SCORE_WEIGHTS.correctAnomaly +
    input.partialCompounds * SCORE_WEIGHTS.partialCompound +
    input.correctStableRealities * SCORE_WEIGHTS.correctStable;

  const penaltyPoints =
    input.incorrectSubmissions * SCORE_WEIGHTS.incorrectDeduction +
    input.insufficientEvidenceSubmissions * SCORE_WEIGHTS.insufficientEvidence +
    input.incorrectStableRealities * SCORE_WEIGHTS.incorrectStable;

  const rawPoints = positivePoints + penaltyPoints;
  const maxRawPoints =
    Math.max(0, input.maxPossibleOpportunities) * SCORE_WEIGHTS.correctAnomaly;

  const normalized =
    maxRawPoints > 0
      ? Math.round((rawPoints / maxRawPoints) * SCORE_SCALE_MAX)
      : rawPoints > 0
        ? SCORE_SCALE_MAX
        : 0;
  const provisionalScore = Math.max(0, Math.min(SCORE_SCALE_MAX, normalized));

  const correctDeductions =
    input.fullDiscoveries +
    input.partialCompounds +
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
    scoringVersion: SCORE_RULES_VERSION,
    rawPoints,
    maxRawPoints,
    provisionalScore,
    accuracyPercent,
    correctDeductions,
    incorrectDeductions,
    missedAnomalies,
  };
}
