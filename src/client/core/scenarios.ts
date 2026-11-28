import {
  AnomalyRegistry,
  DEFAULT_ANOMALY_REGISTRY,
} from './anomalyDefinitions.ts';
import type { ActivationCondition, ScenarioManifest } from './anomalyTypes.ts';
import type { RoomDefinition } from './roomTypes.ts';

export type ManifestValidationResult = {
  readonly valid: boolean;
  readonly errors: readonly string[];
};

const VIRTUAL_TARGET_IDS = new Set(['notebook']);

function validateActivationTiming(
  cond: ActivationCondition,
  anomalyId: string,
  includedIds: ReadonlySet<string>,
  errors: string[]
): void {
  switch (cond.type) {
    case 'elapsed':
      if (cond.seconds < 0 || !Number.isFinite(cond.seconds)) {
        errors.push(`Anomaly ${anomalyId} has invalid elapsed seconds.`);
      }
      break;
    case 'observation_zone':
      if (
        cond.dwellSeconds !== undefined &&
        (cond.dwellSeconds <= 0 || !Number.isFinite(cond.dwellSeconds))
      ) {
        errors.push(`Anomaly ${anomalyId} has invalid dwellSeconds.`);
      }
      break;
    case 'look_away':
      if (cond.durationSeconds <= 0 || !Number.isFinite(cond.durationSeconds)) {
        errors.push(`Anomaly ${anomalyId} has invalid look_away duration.`);
      }
      break;
    case 'anomaly_state':
      if (!includedIds.has(cond.anomalyId)) {
        errors.push(
          `Anomaly ${anomalyId} depends on missing scenario anomaly ${cond.anomalyId}.`
        );
      }
      break;
    default:
      break;
  }
}

/**
 * Validates a scenario manifest against a room definition and anomaly registry.
 */
export function validateScenarioManifest(
  manifest: ScenarioManifest,
  room: RoomDefinition,
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): ManifestValidationResult {
  const errors: string[] = [];

  if (manifest.environmentId !== room.id) {
    errors.push(
      `Scenario ${manifest.id} targets environment ${manifest.environmentId}, expected ${room.id}.`
    );
  }

  const roomObjectIds = new Set(room.objects.map((o) => o.id));
  const seenAnomalyIds = new Set<string>();
  const includedIds = new Set(manifest.anomalies.map((a) => a.anomalyId));

  for (const entry of manifest.anomalies) {
    if (seenAnomalyIds.has(entry.anomalyId)) {
      errors.push(`Duplicate anomaly id in scenario: ${entry.anomalyId}`);
      continue;
    }
    seenAnomalyIds.add(entry.anomalyId);

    const def = registry.get(entry.anomalyId);
    if (def === undefined) {
      errors.push(`Unknown anomaly id in scenario: ${entry.anomalyId}`);
      continue;
    }

    if (!def.compatibleEnvironments.includes(room.id)) {
      errors.push(
        `Anomaly ${def.id} is not compatible with environment ${room.id}.`
      );
    }

    for (const targetId of def.targetObjectIds) {
      if (!roomObjectIds.has(targetId) && !VIRTUAL_TARGET_IDS.has(targetId)) {
        errors.push(
          `Anomaly ${def.id} references missing room object: ${targetId}`
        );
      }
    }

    if (
      def.requiresLinkedObject &&
      (!def.linkedObjectIds || def.linkedObjectIds.length === 0)
    ) {
      errors.push(`Compound anomaly ${def.id} has no linkedObjectIds.`);
    }

    if (def.conflictsWith !== undefined) {
      for (const conflictId of def.conflictsWith) {
        if (includedIds.has(conflictId)) {
          errors.push(
            `Scenario ${manifest.id} pairs conflicting anomalies ${def.id} and ${conflictId}.`
          );
        }
      }
    }

    const activation = entry.activationOverride ?? def.activation;
    validateActivationTiming(activation, def.id, includedIds, errors);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export const SCENARIO_NORMAL: ScenarioManifest = {
  id: 'normal-baseline',
  label: 'Normal Baseline',
  seed: 'baseline-00',
  environmentId: 'bedroom-01',
  anomalies: [],
};

export const SCENARIO_SHOWCASE_THREE: ScenarioManifest = {
  id: 'showcase-trio',
  label: 'Showcase Trio (A01 + A05 + A07)',
  seed: 'showcase-03',
  environmentId: 'bedroom-01',
  anomalies: [{ anomalyId: 'A01' }, { anomalyId: 'A05' }, { anomalyId: 'A07' }],
};

export const SCENARIO_TIME_INFECTION: ScenarioManifest = {
  id: 'time-infection',
  label: 'Time Infection (A12 Compound)',
  seed: 'compound-12',
  environmentId: 'bedroom-01',
  anomalies: [{ anomalyId: 'A12' }],
};

export function createSingleAnomalyScenario(
  anomalyId: string,
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): ScenarioManifest {
  const def = registry.get(anomalyId);
  return {
    id: `single-${anomalyId.toLowerCase()}`,
    label:
      def !== undefined
        ? `${def.id}: ${def.internalName}`
        : `Single ${anomalyId}`,
    seed: `dev-${anomalyId.toLowerCase()}`,
    environmentId: 'bedroom-01',
    anomalies: [{ anomalyId }],
  };
}
