/**
 * Pure daily-challenge identity and versioning contracts shared between client and server.
 * Zero DOM, Phaser, or Devvit runtime dependencies so Phase 5 servers can execute
 * scenario generation deterministically using these exact identities.
 */

export const GENERATOR_VERSION = 'gen-v1.0';
export const ANOMALY_REGISTRY_VERSION = 'reg-v2.0';
export const DAILY_REALITY_COUNT = 3;
export const DAILY_REALITY_DURATION_SECONDS = 150;
export const DAILY_FINALIZING_DURATION_SECONDS = 30;

export type DailyChallengeIdentity = {
  readonly challengeId: string;
  readonly utcDate: string;
  readonly displayNumber: number;
  readonly seed: string;
  readonly rulesVersion: string;
  readonly anomalyRegistryVersion: string;
  readonly generatorVersion: string;
  readonly evaluationVersion: string;
  readonly scoringVersion: string;
};

/**
 * Formats an integer day number into a zero-padded display label (e.g. `Daily #027`).
 */
export function formatDailyNumber(displayNumber: number): string {
  const safe = Math.max(0, Math.floor(displayNumber));
  return `Daily #${String(safe).padStart(3, '0')}`;
}

/**
 * Formats concise daily challenge subtitle copy without spoilers or fabricated community stats.
 */
export function formatDailyChallengeBanner(
  identity: DailyChallengeIdentity
): string {
  return `${formatDailyNumber(identity.displayNumber)} · Three realities · One investigation`;
}

/** Player report capacity is independent of the hidden anomaly generation budget. */
export const MAX_REPORTS_PER_REALITY = 5;
export const MAX_ANOMALIES_PER_REALITY = 3;
export const REPORT_WRITING_POLICY = {
  pauseInvestigation: true,
  maximumSeconds: null,
};
