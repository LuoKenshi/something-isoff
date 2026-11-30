import type { ScenarioManifest } from './anomalyTypes.ts';

/** Same authored normal configuration and seed, with no anomaly instances or hints. */
export function normalReality(scenario: ScenarioManifest): ScenarioManifest {
  return {
    id: `normal-${scenario.seed}`,
    label: 'Look around',
    seed: scenario.seed,
    environmentId: scenario.environmentId,
    anomalies: [],
    ...(scenario.initialObjectOverrides !== undefined
      ? { initialObjectOverrides: scenario.initialObjectOverrides }
      : {}),
  };
}
