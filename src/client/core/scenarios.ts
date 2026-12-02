import {
  AnomalyRegistry,
  DEFAULT_ANOMALY_REGISTRY,
} from './anomalyDefinitions.ts';
import type {
  ActivationCondition,
  AnomalyDefinition,
  ScenarioManifest,
} from './anomalyTypes.ts';
import type { RoomDefinition } from './roomTypes.ts';
import { MAX_ANOMALIES_PER_REALITY } from '../../shared/challenge.ts';

export type ManifestValidationResult = {
  readonly valid: boolean;
  readonly errors: readonly string[];
};

const VIRTUAL_TARGET_IDS = new Set<string>();

/**
 * Checks bidirectional compatibility between two anomaly definitions using explicit
 * conflict lists and shared exclusive behaviour/rendering/interaction groups.
 */
export function areAnomaliesCompatible(
  a: AnomalyDefinition,
  b: AnomalyDefinition
): boolean {
  if (a.id === b.id) return false;
  if (a.conflictsWith?.includes(b.id) || b.conflictsWith?.includes(a.id)) {
    return false;
  }

  if (a.exclusiveGroups !== undefined && b.exclusiveGroups !== undefined) {
    for (const grp of a.exclusiveGroups) {
      if (b.exclusiveGroups.includes(grp)) {
        return false;
      }
    }
  }

  // Prevent disabling/blocking an interaction required by another anomaly in the same reality
  const aPreventsTvChannel =
    a.exclusiveGroups?.includes('tv-blocks-channel') ?? false;
  const bPreventsTvChannel =
    b.exclusiveGroups?.includes('tv-blocks-channel') ?? false;
  if (
    (aPreventsTvChannel &&
      (b.requiredInteractionTypes?.includes('tv_channel') ?? false)) ||
    (bPreventsTvChannel &&
      (a.requiredInteractionTypes?.includes('tv_channel') ?? false))
  ) {
    return false;
  }

  return true;
}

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
  const includedDefs: AnomalyDefinition[] = [];
  let totalReportCost = 0;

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

    for (const prev of includedDefs) {
      if (!areAnomaliesCompatible(prev, def)) {
        errors.push(
          `Scenario ${manifest.id} pairs conflicting anomalies ${prev.id} and ${def.id}.`
        );
      }
    }
    includedDefs.push(def);
    totalReportCost += def.reportBudgetCost ?? 1;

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

    const activation = entry.activationOverride ?? def.activation;
    validateActivationTiming(activation, def.id, includedIds, errors);
  }

  if (
    manifest.anomalies.length > MAX_ANOMALIES_PER_REALITY ||
    totalReportCost > MAX_ANOMALIES_PER_REALITY
  ) {
    errors.push(
      `Scenario ${manifest.id} exceeds ${MAX_ANOMALIES_PER_REALITY}-anomaly budget (cost ${totalReportCost}).`
    );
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
