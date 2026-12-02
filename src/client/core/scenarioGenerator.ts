import {
  MAX_REPORTS_PER_REALITY,
  MAX_ANOMALIES_PER_REALITY,
} from '../../shared/challenge.ts';
import {
  ANOMALY_REGISTRY_VERSION,
  DAILY_FINALIZING_DURATION_SECONDS,
  DAILY_REALITY_COUNT,
  DAILY_REALITY_DURATION_SECONDS,
  GENERATOR_VERSION,
  type DailyChallengeIdentity,
} from '../../shared/challenge.ts';
import { SCORE_RULES_VERSION } from '../../shared/scoring.ts';
import {
  AnomalyRegistry,
  DEFAULT_ANOMALY_REGISTRY,
} from './anomalyDefinitions.ts';
import type {
  ActivationCondition,
  AnomalyDefinition,
  ScenarioAnomalyEntry,
  ScenarioManifest,
  SeededAnomalyParams,
} from './anomalyTypes.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { EVALUATOR_VERSION } from './naturalLanguageTypes.ts';
import { createSeededRng } from './prng.ts';
import type { RoomDefinition } from './roomTypes.ts';
import {
  areAnomaliesCompatible,
  validateScenarioManifest,
} from './scenarios.ts';
import type { RealityConfig, SessionManifest } from './sessionTypes.ts';

export type ScenarioGenerationOptions = {
  readonly seed: string;
  readonly environmentId?: string;
  readonly room?: RoomDefinition;
  readonly registry?: AnomalyRegistry;
  readonly maxReportBudget?: number;
  readonly maxSubtleOrSlowPerReality?: number;
  readonly realityDurationSeconds?: number;
  readonly stableProbability?: number;
  readonly maxStableRealities?: number;
  readonly previousDayAnomalyIds?: readonly string[];
  readonly rulesVersion?: string;
  readonly generatorVersion?: string;
  readonly registryVersion?: string;
};

export type DailyGenerationInput = {
  readonly challengeId: string;
  readonly utcDate: string;
  readonly displayNumber: number;
  readonly seed: string;
  readonly rulesVersion?: string;
  readonly generatorVersion?: string;
  readonly anomalyRegistryVersion?: string;
  readonly evaluationVersion?: string;
  readonly scoringVersion?: string;
  readonly previousDayAnomalyIds?: readonly string[];
  readonly registry?: AnomalyRegistry;
  readonly room?: RoomDefinition;
};

let seedSequence = 0;

/**
 * Generates a fresh non-deterministic session seed for Standard Play and Practice runs.
 */
export function createFreshSessionSeed(prefix = 'session'): string {
  seedSequence += 1;
  let entropy = Math.floor(Date.now());
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const arr = new Uint32Array(2);
    globalThis.crypto.getRandomValues(arr);
    const a = arr[0] ?? 0;
    const b = arr[1] ?? 0;
    entropy = (a ^ b) >>> 0;
  }
  return `${prefix}-${Date.now().toString(36)}-${seedSequence}-${entropy.toString(36)}`;
}

function buildSeededEntry(
  def: AnomalyDefinition,
  rng: () => number
): ScenarioAnomalyEntry {
  const variations = def.allowedVariations;
  let activationOverride: ActivationCondition | undefined;
  let delay: number | undefined;

  if (
    variations?.activationDelays !== undefined &&
    variations.activationDelays.length > 0
  ) {
    const pickedDelay =
      variations.activationDelays[
        Math.floor(rng() * variations.activationDelays.length)
      ];
    if (pickedDelay !== undefined) {
      delay = pickedDelay;
      if (def.activation.type === 'elapsed') {
        activationOverride = { type: 'elapsed', seconds: pickedDelay };
      } else if (def.activation.type === 'observation_zone') {
        activationOverride = {
          ...def.activation,
          dwellSeconds: pickedDelay,
        };
      } else if (def.activation.type === 'look_away') {
        activationOverride = {
          ...def.activation,
          durationSeconds: pickedDelay,
        };
      }
    }
  }

  const pickedVariant =
    variations?.variants !== undefined && variations.variants.length > 0
      ? variations.variants[Math.floor(rng() * variations.variants.length)]
      : undefined;

  const pickedMissing =
    variations?.missingFurnitureIds !== undefined &&
    variations.missingFurnitureIds.length > 0
      ? variations.missingFurnitureIds[
          Math.floor(rng() * variations.missingFurnitureIds.length)
        ]
      : undefined;

  const pickedJump =
    variations?.clockJumpMinutes !== undefined &&
    variations.clockJumpMinutes.length > 0
      ? variations.clockJumpMinutes[
          Math.floor(rng() * variations.clockJumpMinutes.length)
        ]
      : undefined;

  const seededParams: SeededAnomalyParams = {
    ...(delay !== undefined ? { activationDelaySeconds: delay } : {}),
    ...(pickedVariant !== undefined ? { variant: pickedVariant } : {}),
    ...(pickedMissing !== undefined
      ? { missingFurnitureId: pickedMissing }
      : {}),
    ...(pickedJump !== undefined ? { clockJumpMinutes: pickedJump } : {}),
    ...(def.id === 'A09' ? { initialArrangement: rng() < 0.5 ? 0 : 1 } : {}),
    ...(def.id === 'A10' ? { chairRouteSeed: Math.floor(rng() * 10000) } : {}),
  };

  return {
    anomalyId: def.id,
    ...(activationOverride !== undefined ? { activationOverride } : {}),
    ...(Object.keys(seededParams).length > 0 ? { seededParams } : {}),
  };
}

function isSlowOrSubtle(def: AnomalyDefinition): boolean {
  return (
    def.difficulty === 'subtle' || (def.expectedDiscoverySeconds ?? 20) >= 34
  );
}

/**
 * Checks whether `candidate` can safely join `selected` in the same reality
 * without violating compatibility rules, report budget, or discovery pacing.
 */
export function canAddAnomalyToReality(
  candidate: AnomalyDefinition,
  selected: readonly AnomalyDefinition[],
  options?: {
    readonly maxReportBudget?: number;
    readonly maxSubtleOrSlowPerReality?: number;
    readonly environmentId?: string;
  }
): boolean {
  const envId = options?.environmentId ?? 'bedroom-01';
  if (!candidate.compatibleEnvironments.includes(envId)) {
    return false;
  }

  for (const existing of selected) {
    if (!areAnomaliesCompatible(existing, candidate)) {
      return false;
    }
  }

  const maxBudget = Math.min(
    options?.maxReportBudget ?? MAX_ANOMALIES_PER_REALITY,
    MAX_ANOMALIES_PER_REALITY
  );
  const currentCost = selected.reduce(
    (sum, item) => sum + (item.reportBudgetCost ?? 1),
    0
  );
  if (currentCost + (candidate.reportBudgetCost ?? 1) > maxBudget) {
    return false;
  }

  const maxSlow = options?.maxSubtleOrSlowPerReality ?? 2;
  const slowCount = selected.filter(isSlowOrSubtle).length;
  if (isSlowOrSubtle(candidate) && slowCount >= maxSlow) {
    return false;
  }

  // Ensure total combined discovery effort fits comfortably inside 150s
  const totalExpected =
    selected.reduce(
      (sum, item) => sum + (item.expectedDiscoverySeconds ?? 20),
      0
    ) + (candidate.expectedDiscoverySeconds ?? 20);
  if (selected.length >= 2 && totalExpected > 115) {
    return false;
  }

  return true;
}

function pickWeightedDefinition(
  pool: readonly AnomalyDefinition[],
  rng: () => number,
  excludedIds: ReadonlySet<string>,
  downweightedIds: ReadonlySet<string>,
  selectedInReality: readonly AnomalyDefinition[],
  budgetOptions: {
    readonly maxReportBudget: number;
    readonly maxSubtleOrSlowPerReality: number;
    readonly environmentId: string;
  }
): AnomalyDefinition | null {
  const eligible = pool.filter(
    (def) =>
      !excludedIds.has(def.id) &&
      canAddAnomalyToReality(def, selectedInReality, budgetOptions)
  );
  if (eligible.length === 0) return null;

  let totalWeight = 0;
  const weights: number[] = [];
  for (const item of eligible) {
    const baseWeight = item.generationWeight ?? 1;
    // Discourage repeating yesterday's anomaly lineup unless needed for compatibility
    const factor = downweightedIds.has(item.id) ? 0.35 : 1.0;
    const w = Math.max(0.05, baseWeight * factor);
    weights.push(w);
    totalWeight += w;
  }

  let threshold = rng() * totalWeight;
  for (let i = 0; i < eligible.length; i += 1) {
    const item = eligible[i];
    const w = weights[i] ?? 0;
    if (item === undefined) continue;
    threshold -= w;
    if (threshold <= 0) {
      return item;
    }
  }
  return eligible[eligible.length - 1] ?? null;
}

/**
 * Generates one bounded, compatible ScenarioManifest for a single reality.
 * Falls back safely to a minimal valid selection if strict constraints exhaust retries.
 */
export function generateCompatibleScenario(params: {
  readonly id: string;
  readonly label: string;
  readonly seed: string;
  readonly targetCount: number;
  readonly excludedIds?: ReadonlySet<string>;
  readonly previousDayIds?: ReadonlySet<string>;
  readonly registry?: AnomalyRegistry;
  readonly room?: RoomDefinition;
  readonly maxReportBudget?: number;
}): ScenarioManifest {
  const registry = params.registry ?? DEFAULT_ANOMALY_REGISTRY;
  const room = params.room ?? BEDROOM_ROOM;
  const excluded = params.excludedIds ?? new Set<string>();
  const downweighted = params.previousDayIds ?? new Set<string>();
  const maxReportBudget = Math.min(
    params.maxReportBudget ?? MAX_ANOMALIES_PER_REALITY,
    MAX_ANOMALIES_PER_REALITY
  );
  const targetCount = Math.min(
    MAX_ANOMALIES_PER_REALITY,
    Math.max(0, Math.floor(params.targetCount))
  );

  if (params.targetCount <= 0) {
    return {
      id: params.id,
      label: params.label,
      seed: params.seed,
      environmentId: room.id,
      anomalies: [],
    };
  }

  const allDefs = registry.getAll();
  const maxAttempts = 64;
  let bestSelection: AnomalyDefinition[] = [];

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const attemptRng = createSeededRng(`${params.seed}:try-${attempt}`);
    const chosen: AnomalyDefinition[] = [];

    for (let slot = 0; slot < targetCount; slot += 1) {
      const nextDef = pickWeightedDefinition(
        allDefs,
        attemptRng,
        new Set([...excluded, ...chosen.map((c) => c.id)]),
        downweighted,
        chosen,
        {
          maxReportBudget,
          maxSubtleOrSlowPerReality: 2,
          environmentId: room.id,
        }
      );
      if (nextDef === null) break;
      chosen.push(nextDef);
    }

    if (chosen.length > bestSelection.length) {
      bestSelection = chosen;
    }
    if (chosen.length === targetCount) {
      bestSelection = chosen;
      break;
    }
  }

  // Safe fallback if session-wide exclusions constrained the pool tightly
  if (bestSelection.length === 0) {
    const fallbackRng = createSeededRng(`${params.seed}:fallback`);
    const fallback = pickWeightedDefinition(
      allDefs,
      fallbackRng,
      excluded,
      downweighted,
      [],
      {
        maxReportBudget,
        maxSubtleOrSlowPerReality: 2,
        environmentId: room.id,
      }
    );
    if (fallback !== null) {
      bestSelection = [fallback];
    }
  }

  const paramRng = createSeededRng(`${params.seed}:params`);
  const entries = bestSelection.map((def) => buildSeededEntry(def, paramRng));
  const candidateManifest: ScenarioManifest = {
    id: params.id,
    label: params.label,
    seed: params.seed,
    environmentId: room.id,
    anomalies: entries,
  };

  const check = validateScenarioManifest(candidateManifest, room, registry);
  if (!check.valid) {
    return {
      id: params.id,
      label: params.label,
      seed: params.seed,
      environmentId: room.id,
      anomalies: entries.slice(0, 1),
    };
  }
  return candidateManifest;
}

function chooseRealityAnomalyCount(rng: () => number): 1 | 2 | 3 | 4 | 5 {
  const roll = rng();
  if (roll < 0.1) return 1;
  if (roll < 0.32) return 2;
  if (roll < 0.62) return 3;
  if (roll < 0.86) return 4;
  return 5;
}

function generateThreeRealityConfigs(
  options: ScenarioGenerationOptions
): readonly RealityConfig[] {
  const registry = options.registry ?? DEFAULT_ANOMALY_REGISTRY;
  const room = options.room ?? BEDROOM_ROOM;
  const rulesVer = options.rulesVersion ?? '0.4.3.0';
  const genVer = options.generatorVersion ?? GENERATOR_VERSION;
  const regVer = options.registryVersion ?? ANOMALY_REGISTRY_VERSION;

  const compositeSeed = `${options.seed}|${room.id}|${rulesVer}|${genVer}|${regVer}`;
  const rng = createSeededRng(compositeSeed);

  const stableProbability = options.stableProbability ?? 0.18;
  const maxStable = Math.min(1, options.maxStableRealities ?? 1);
  const includeStable = maxStable > 0 && rng() < stableProbability;
  const stableSlot = includeStable
    ? Math.floor(rng() * DAILY_REALITY_COUNT)
    : -1;

  // Shuffle generation slot order so slot difficulty/count isn't hardcoded
  const slotOrder = [0, 1, 2];
  for (let i = slotOrder.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const a = slotOrder[i];
    const b = slotOrder[j];
    if (a !== undefined && b !== undefined) {
      slotOrder[i] = b;
      slotOrder[j] = a;
    }
  }

  const usedInSession = new Set<string>();
  const prevDaySet = new Set(options.previousDayAnomalyIds ?? []);
  const scenarioBySlot = new Map<number, ScenarioManifest>();
  const duration =
    options.realityDurationSeconds ?? DAILY_REALITY_DURATION_SECONDS;

  for (const slot of slotOrder) {
    const slotNum = slot + 1;
    if (slot === stableSlot) {
      scenarioBySlot.set(slot, {
        id: `${options.seed}-r${slotNum}-normal`,
        label: `Reality 0${slotNum}`,
        seed: `${compositeSeed}:r${slotNum}`,
        environmentId: room.id,
        anomalies: [],
      });
      continue;
    }

    const desiredCount = chooseRealityAnomalyCount(rng);
    const sc = generateCompatibleScenario({
      id: `${options.seed}-r${slotNum}`,
      label: `Reality 0${slotNum}`,
      seed: `${compositeSeed}:r${slotNum}`,
      targetCount: desiredCount,
      excludedIds: usedInSession,
      previousDayIds: prevDaySet,
      registry,
      room,
      maxReportBudget: options.maxReportBudget ?? MAX_ANOMALIES_PER_REALITY,
    });
    for (const a of sc.anomalies) {
      usedInSession.add(a.anomalyId);
    }
    scenarioBySlot.set(slot, sc);
  }

  const realities: RealityConfig[] = [];
  for (let i = 0; i < DAILY_REALITY_COUNT; i += 1) {
    const sc = scenarioBySlot.get(i) ?? {
      id: `${options.seed}-r${i + 1}-safe`,
      label: `Reality 0${i + 1}`,
      seed: `${compositeSeed}:r${i + 1}`,
      environmentId: room.id,
      anomalies: [],
    };
    realities.push({
      index: i,
      label: `Reality 0${i + 1}`,
      scenario: sc,
      durationSeconds: duration,
    });
  }

  return realities;
}

/**
 * Generates a deterministic, daily-compatible 3-reality SessionManifest.
 * Phase 5 servers can execute this exact function from UTC daily seeds.
 */
export function generateDailySessionManifest(
  input: DailyGenerationInput
): SessionManifest {
  const rulesVersion = input.rulesVersion ?? '0.4.3.0';
  const generatorVersion = input.generatorVersion ?? GENERATOR_VERSION;
  const anomalyRegistryVersion =
    input.anomalyRegistryVersion ?? ANOMALY_REGISTRY_VERSION;
  const evaluationVersion = input.evaluationVersion ?? EVALUATOR_VERSION;
  const scoringVersion = input.scoringVersion ?? SCORE_RULES_VERSION;

  const dailyIdentity: DailyChallengeIdentity = {
    challengeId: input.challengeId,
    utcDate: input.utcDate,
    displayNumber: input.displayNumber,
    seed: input.seed,
    rulesVersion,
    anomalyRegistryVersion,
    generatorVersion,
    evaluationVersion,
    scoringVersion,
  };

  const compositeSeed = `${input.challengeId}|${input.utcDate}|${input.seed}`;
  const realities = generateThreeRealityConfigs({
    seed: compositeSeed,
    ...(input.registry !== undefined ? { registry: input.registry } : {}),
    ...(input.room !== undefined ? { room: input.room } : {}),
    ...(input.previousDayAnomalyIds !== undefined
      ? { previousDayAnomalyIds: input.previousDayAnomalyIds }
      : {}),
    rulesVersion,
    generatorVersion,
    registryVersion: anomalyRegistryVersion,
  });

  return {
    id: `daily-${input.challengeId}`,
    label: `Daily #${String(Math.max(0, Math.floor(input.displayNumber))).padStart(3, '0')}`,
    description:
      'Unlimited Look around preparation, then three 150s realities with 30s report-finishing windows.',
    mode: 'standard',
    environmentId: input.room?.id ?? BEDROOM_ROOM.id,
    seed: input.seed,
    rulesVersion,
    preparationUntimed: true,
    orientationDurationSeconds: 0,
    finalizingDurationSeconds: DAILY_FINALIZING_DURATION_SECONDS,
    transitionDurationSeconds: 1.1,
    maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
    timingEnabled: true,
    allowDeveloperControls: false,
    dailyIdentity,
    realities,
  };
}

/**
 * Generates a randomized 3-reality Standard Play investigation with unlimited Look around.
 */
export function generateStandardInvestigationManifest(
  seed = createFreshSessionSeed('std'),
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): SessionManifest {
  const realities = generateThreeRealityConfigs({
    seed,
    registry,
  });

  return {
    id: `standard-${seed}`,
    label: 'Investigation (3 Realities)',
    description:
      'Unlimited Look around preparation followed by three 150s realities and 30s report-finishing windows.',
    mode: 'standard',
    environmentId: BEDROOM_ROOM.id,
    seed,
    rulesVersion: '0.4.3.0',
    preparationUntimed: true,
    orientationDurationSeconds: 0,
    finalizingDurationSeconds: DAILY_FINALIZING_DURATION_SECONDS,
    transitionDurationSeconds: 1.1,
    maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
    timingEnabled: true,
    allowDeveloperControls: false,
    realities,
  };
}

/**
 * Generates a fresh randomized 3-reality untimed Practice investigation.
 */
export function generateRandomPracticeManifest(
  seed = createFreshSessionSeed('practice'),
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): SessionManifest {
  const realities = generateThreeRealityConfigs({
    seed,
    registry,
    realityDurationSeconds: 0,
  });

  return {
    id: `practice-random-${seed}`,
    label: 'Random Practice (3 Realities)',
    description:
      'Explore three freshly generated realities without a timer and test findings right away.',
    mode: 'practice',
    environmentId: BEDROOM_ROOM.id,
    seed,
    rulesVersion: '0.4.3.0',
    orientationDurationSeconds: 0,
    transitionDurationSeconds: 0.9,
    maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
    timingEnabled: false,
    allowDeveloperControls: true,
    realities,
  };
}
