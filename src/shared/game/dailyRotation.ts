import { DEFAULT_ANOMALY_REGISTRY } from './anomalyDefinitions.ts';
import { createSeededRng } from './prng.ts';
import {
  buildSeededEntry,
  canAddAnomalyToReality,
} from './scenarioGenerator.ts';
import type { SessionManifest } from './sessionTypes.ts';
import type { AnomalyDefinition } from './anomalyTypes.ts';

export const ROTATION_VERSION = 'deck-v1';
export type RotationState = {
  version: typeof ROTATION_VERSION;
  epoch: string;
  cycle: number;
  used: string[];
  lastSeen: Record<string, string>;
  pairs: Record<string, string>;
};

export function newRotation(epoch: string): RotationState {
  return {
    version: ROTATION_VERSION,
    epoch,
    cycle: 1,
    used: [],
    lastSeen: {},
    pairs: {},
  };
}

export function parseRotation(
  raw: string | undefined,
  epoch: string
): RotationState {
  if (raw === undefined) return newRotation(epoch);
  const value: unknown = JSON.parse(raw);
  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== ROTATION_VERSION ||
    !('epoch' in value) ||
    typeof value.epoch !== 'string' ||
    !('cycle' in value) ||
    typeof value.cycle !== 'number' ||
    !('used' in value) ||
    !Array.isArray(value.used) ||
    !value.used.every((id: unknown) => typeof id === 'string') ||
    !('lastSeen' in value) ||
    !isDateMap(value.lastSeen) ||
    !('pairs' in value) ||
    !isDateMap(value.pairs)
  ) {
    throw new Error(
      'Invalid official rotation state; refusing to reset history'
    );
  }
  const used: string[] = [];
  for (const id of value.used) if (typeof id === 'string') used.push(id);
  const known = new Set(DEFAULT_ANOMALY_REGISTRY.getAll().map((def) => def.id));
  if (new Set(used).size !== used.length || used.some((id) => !known.has(id)))
    throw new Error('Invalid rotation deck');
  return {
    version: ROTATION_VERSION,
    epoch: value.epoch,
    cycle: value.cycle,
    used,
    lastSeen: value.lastSeen,
    pairs: value.pairs,
  };
}

function isDateMap(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((date) => typeof date === 'string')
  );
}

/** Consume only unused cards. Incompatible tails are deferred, never discarded.
 * A new day's first non-stable reality is empty, so even the hardest tail can
 * always advance. Counts may be smaller at a constrained boundary, never larger.
 */
export function rotateDailyManifest(
  template: SessionManifest,
  previous: RotationState,
  date: string
) {
  const state: RotationState = structuredClone(previous);
  const yesterday = new Date(Date.parse(date + 'T00:00:00Z') - 86400000)
    .toISOString()
    .slice(0, 10);
  const definitions = DEFAULT_ANOMALY_REGISTRY.getAll();
  const today = new Set<string>();
  const rng = createSeededRng(`${template.seed}:${ROTATION_VERSION}`);
  const assignments: { id: string; cycle: number }[] = [];
  const realities = template.realities.map((reality) => {
    const selected: AnomalyDefinition[] = [];
    for (let slot = 0; slot < reality.scenario.anomalies.length; slot++) {
      if (state.used.length === definitions.length) {
        state.cycle++;
        state.used = [];
      }
      const candidates = definitions.filter(
        (def) =>
          !state.used.includes(def.id) &&
          !today.has(def.id) &&
          state.lastSeen[def.id] !== yesterday &&
          canAddAnomalyToReality(def, selected)
      );
      const ranked = candidates.map((def) => ({
        def,
        tie: rng(),
        last: state.lastSeen[def.id] ?? '',
        pair: selected.reduce((latest, other) => {
          const seen = state.pairs[[def.id, other.id].sort().join(':')] ?? '';
          return seen > latest ? seen : latest;
        }, ''),
      }));
      ranked.sort(
        (a, b) =>
          a.last.localeCompare(b.last) ||
          a.pair.localeCompare(b.pair) ||
          a.tie - b.tie
      );
      const next = ranked[0]?.def;
      if (!next) break;
      assignments.push({ id: next.id, cycle: state.cycle });
      state.used.push(next.id);
      today.add(next.id);
      state.lastSeen[next.id] = date;
      for (const other of selected)
        state.pairs[[next.id, other.id].sort().join(':')] = date;
      selected.push(next);
    }
    return {
      ...reality,
      scenario: {
        ...reality.scenario,
        anomalies: selected.map((def) => buildSeededEntry(def, rng)),
      },
    };
  });
  return { manifest: { ...template, realities }, state, assignments };
}
