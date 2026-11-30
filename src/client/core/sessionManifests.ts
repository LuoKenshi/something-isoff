import { MAX_REPORTS_PER_REALITY } from '../../shared/challenge.ts';
import {
  AnomalyRegistry,
  DEFAULT_ANOMALY_REGISTRY,
} from './anomalyDefinitions.ts';
import type { ScenarioManifest } from './anomalyTypes.ts';
import { createSeededRng } from './prng.ts';
import type { RoomDefinition } from './roomTypes.ts';
import {
  generateRandomPracticeManifest,
  generateStandardInvestigationManifest,
} from './scenarioGenerator.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_NORMAL,
  SCENARIO_SHOWCASE_THREE,
  validateScenarioManifest,
  type ManifestValidationResult,
} from './scenarios.ts';
import type { RealityConfig, SessionManifest } from './sessionTypes.ts';

export const RULES_VERSION_PHASE_4 = '0.4.2.0';

/**
 * Validates a complete SessionManifest including timings, deduction caps,
 * tutorial configuration, and each reality's ScenarioManifest.
 */
export function validateSessionManifest(
  manifest: SessionManifest,
  room: RoomDefinition,
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): ManifestValidationResult {
  const errors: string[] = [];

  if (!manifest.id.trim()) {
    errors.push('Session manifest id cannot be empty.');
  }

  if (manifest.environmentId !== room.id) {
    errors.push(
      `Session ${manifest.id} targets environment ${manifest.environmentId}, expected ${room.id}.`
    );
  }

  if (
    manifest.orientationDurationSeconds < 0 ||
    !Number.isFinite(manifest.orientationDurationSeconds)
  ) {
    errors.push(
      `Session ${manifest.id} has invalid orientationDurationSeconds.`
    );
  }

  if (
    manifest.transitionDurationSeconds < 0 ||
    !Number.isFinite(manifest.transitionDurationSeconds)
  ) {
    errors.push(
      `Session ${manifest.id} has invalid transitionDurationSeconds.`
    );
  }

  if (
    manifest.maxDeductionsPerReality < 1 ||
    !Number.isInteger(manifest.maxDeductionsPerReality)
  ) {
    errors.push(`Session ${manifest.id} must allow at least 1 deduction.`);
  }

  if (manifest.realities.length === 0) {
    errors.push(`Session ${manifest.id} must define at least one reality.`);
  }

  const seenIndices = new Set<number>();
  for (let i = 0; i < manifest.realities.length; i += 1) {
    const reality = manifest.realities[i];
    if (reality === undefined) continue;

    if (seenIndices.has(reality.index)) {
      errors.push(
        `Duplicate reality index ${reality.index} in ${manifest.id}.`
      );
    }
    seenIndices.add(reality.index);

    if (
      manifest.timingEnabled &&
      (reality.durationSeconds <= 0 ||
        !Number.isFinite(reality.durationSeconds))
    ) {
      errors.push(
        `Reality ${reality.index} in timed session ${manifest.id} needs positive duration.`
      );
    }

    const scCheck = validateScenarioManifest(reality.scenario, room, registry);
    if (!scCheck.valid) {
      for (const err of scCheck.errors) {
        errors.push(`Reality ${reality.index}: ${err}`);
      }
    }
  }

  if (manifest.tutorial !== undefined && manifest.tutorial.enabled) {
    const tutDef = registry.get(manifest.tutorial.anomalyId);
    if (tutDef === undefined) {
      errors.push(
        `Tutorial references unknown anomaly: ${manifest.tutorial.anomalyId}`
      );
    } else if (!tutDef.compatibleEnvironments.includes(room.id)) {
      errors.push(
        `Tutorial anomaly ${tutDef.id} is incompatible with ${room.id}.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

const SCENARIO_STANDARD_R1: ScenarioManifest = {
  id: 'std-r1-wrong-shadow-wardrobe',
  label: 'Reality 01',
  seed: 'phase4-std-r1',
  environmentId: 'bedroom-01',
  anomalies: [{ anomalyId: 'A04' }, { anomalyId: 'A05' }],
};

const SCENARIO_STANDARD_R2: ScenarioManifest = {
  id: 'std-r2-reflection-channel',
  label: 'Reality 02',
  seed: 'phase4-std-r2',
  environmentId: 'bedroom-01',
  anomalies: [{ anomalyId: 'A01' }, { anomalyId: 'A03' }],
};

const SCENARIO_STANDARD_R3: ScenarioManifest = {
  id: 'std-r3-time-infection',
  label: 'Reality 03',
  seed: 'phase4-std-r3',
  environmentId: 'bedroom-01',
  anomalies: [{ anomalyId: 'A12' }, { anomalyId: 'A11' }],
};

/**
 * Authored 3-reality local investigation:
 * Unlimited Look around preparation -> three 150s realities each followed by a
 * 30s frozen report-finalisation phase.
 */
export const SESSION_STANDARD_THREE: SessionManifest = {
  id: 'standard-three-realities',
  label: 'Standard Investigation (3 Realities)',
  description:
    'Unlimited Look around preparation followed by three 150s realities and 30s report-finishing windows.',
  mode: 'standard',
  environmentId: 'bedroom-01',
  seed: 'local-standard-v4',
  rulesVersion: RULES_VERSION_PHASE_4,
  preparationUntimed: true,
  orientationDurationSeconds: 0,
  finalizingDurationSeconds: 30,
  transitionDurationSeconds: 1.1,
  maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
  timingEnabled: true,
  allowDeveloperControls: false,
  realities: [
    {
      index: 0,
      label: 'Reality 01',
      scenario: SCENARIO_STANDARD_R1,
      durationSeconds: 150,
    },
    {
      index: 1,
      label: 'Reality 02',
      scenario: SCENARIO_STANDARD_R2,
      durationSeconds: 150,
    },
    {
      index: 2,
      label: 'Reality 03',
      scenario: SCENARIO_STANDARD_R3,
      durationSeconds: 150,
    },
  ],
};

/**
 * Authored session whose stable reality slot is deterministically shuffled
 * by its seed rather than fixed to a predictable slot.
 */
export function createSeededMixedSession(
  seed = 'local-mixed-01'
): SessionManifest {
  const rng = createSeededRng(seed);
  const scenarios: ScenarioManifest[] = [
    SCENARIO_NORMAL,
    {
      id: `${seed}-r-door-pillow`,
      label: 'Window / Pillow Shift',
      seed: `${seed}-a`,
      environmentId: 'bedroom-01',
      anomalies: [{ anomalyId: 'A06' }, { anomalyId: 'A08' }],
    },
    {
      id: `${seed}-r-desk-invert`,
      label: 'Desk / Window Shift',
      seed: `${seed}-b`,
      environmentId: 'bedroom-01',
      anomalies: [{ anomalyId: 'A07' }, { anomalyId: 'A09' }],
    },
  ];

  // Deterministic Fisher-Yates shuffle so stable reality slot varies by seed
  for (let i = scenarios.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = scenarios[i];
    const swap = scenarios[j];
    if (tmp !== undefined && swap !== undefined) {
      scenarios[i] = swap;
      scenarios[j] = tmp;
    }
  }

  const realities: RealityConfig[] = scenarios.map((sc, idx) => ({
    index: idx,
    label: `Reality 0${idx + 1}`,
    scenario: sc,
    durationSeconds: 150,
  }));

  return {
    id: `mixed-${seed}`,
    label: 'Seeded Unpredictable Investigation',
    description:
      'Unlimited Look around preparation and three 150s realities where a normal room may occur in any slot.',
    mode: 'standard',
    environmentId: 'bedroom-01',
    seed,
    rulesVersion: RULES_VERSION_PHASE_4,
    preparationUntimed: true,
    orientationDurationSeconds: 0,
    finalizingDurationSeconds: 30,
    transitionDurationSeconds: 1.1,
    maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
    timingEnabled: true,
    allowDeveloperControls: false,
    realities,
  };
}

/**
 * Normal-reality test session with zero anomalies for verifying stable declarations.
 */
export const SESSION_NORMAL_TEST: SessionManifest = {
  id: 'normal-test-session',
  label: 'Normal Reality Check',
  description:
    'Two normal realities to test ordinary exploration and "Nothing was wrong" claims.',
  mode: 'standard',
  environmentId: 'bedroom-01',
  seed: 'local-normal-check',
  rulesVersion: RULES_VERSION_PHASE_4,
  preparationUntimed: true,
  orientationDurationSeconds: 0,
  finalizingDurationSeconds: 30,
  transitionDurationSeconds: 1.0,
  maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
  timingEnabled: true,
  allowDeveloperControls: false,
  realities: [
    {
      index: 0,
      label: 'Reality 01',
      scenario: SCENARIO_NORMAL,
      durationSeconds: 75,
    },
    {
      index: 1,
      label: 'Reality 02',
      scenario: SCENARIO_NORMAL,
      durationSeconds: 75,
    },
  ],
};

/**
 * Compound-anomaly focused local investigation for testing linked deductions.
 */
export const SESSION_COMPOUND_TEST: SessionManifest = {
  id: 'compound-test-session',
  label: 'Compound Anomaly Test',
  description: 'Focused investigation on linked temporal causality.',
  mode: 'standard',
  environmentId: 'bedroom-01',
  seed: 'local-compound-check',
  rulesVersion: RULES_VERSION_PHASE_4,
  preparationUntimed: true,
  orientationDurationSeconds: 0,
  finalizingDurationSeconds: 30,
  transitionDurationSeconds: 1.0,
  maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
  timingEnabled: true,
  allowDeveloperControls: false,
  realities: [
    {
      index: 0,
      label: 'Reality 01',
      scenario: {
        id: 'compound-focus-a12',
        label: 'Time Infection Focus',
        seed: 'compound-focus-01',
        environmentId: 'bedroom-01',
        anomalies: [{ anomalyId: 'A12' }],
      },
      durationSeconds: 90,
    },
  ],
};

/**
 * Untimed practice session allowing open experimentation and immediate feedback.
 */
export const SESSION_PRACTICE_UNTIMED: SessionManifest = {
  id: 'practice-untimed',
  label: 'Untimed Practice',
  description:
    'Explore freely without a timer and test scenarios with instant feedback.',
  mode: 'practice',
  environmentId: 'bedroom-01',
  seed: 'local-practice',
  rulesVersion: RULES_VERSION_PHASE_4,
  orientationDurationSeconds: 0,
  transitionDurationSeconds: 0.9,
  maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
  timingEnabled: false,
  allowDeveloperControls: true,
  realities: [
    {
      index: 0,
      label: 'Practice Room',
      scenario: SCENARIO_SHOWCASE_THREE,
      durationSeconds: 0,
    },
  ],
};

/**
 * Creates an untimed practice session configured with any specific scenario or anomaly.
 */
export function createPracticeSessionManifest(
  scenario: ScenarioManifest = SCENARIO_SHOWCASE_THREE,
  customId?: string
): SessionManifest {
  return {
    ...SESSION_PRACTICE_UNTIMED,
    id: customId ?? `practice-${scenario.id}`,
    label: `Practice: ${scenario.label}`,
    seed: scenario.seed,
    realities: [
      {
        index: 0,
        label: scenario.label,
        scenario,
        durationSeconds: 0,
      },
    ],
  };
}

/**
 * Optional scripted tutorial using A07 (An Inverted World), avoiding spoilers
 * for A01, A03, and A12.
 */
export const SESSION_TUTORIAL: SessionManifest = {
  id: 'interactive-tutorial',
  label: 'Guided Tutorial',
  description:
    'Learn movement, inspection, notebook logging, and anomaly reporting.',
  mode: 'tutorial',
  environmentId: 'bedroom-01',
  seed: 'tutorial-seed-01',
  rulesVersion: RULES_VERSION_PHASE_4,
  orientationDurationSeconds: 0,
  transitionDurationSeconds: 0.8,
  maxDeductionsPerReality: MAX_REPORTS_PER_REALITY,
  timingEnabled: false,
  allowDeveloperControls: false,
  tutorial: {
    enabled: true,
    anomalyId: 'A07',
    skipAllowed: true,
  },
  realities: [
    {
      index: 0,
      label: 'Training Room',
      scenario: createSingleAnomalyScenario('A07'),
      durationSeconds: 0,
    },
  ],
};

export const ALL_LOCAL_SESSION_MANIFESTS: readonly SessionManifest[] = [
  SESSION_STANDARD_THREE,
  SESSION_NORMAL_TEST,
  SESSION_COMPOUND_TEST,
  SESSION_PRACTICE_UNTIMED,
];

/**
 * Creates a fresh randomized 3-reality Standard investigation manifest.
 */
export function createRandomStandardSession(seed?: string): SessionManifest {
  return generateStandardInvestigationManifest(seed);
}

/**
 * Creates a fresh randomized 3-reality Practice investigation manifest.
 */
export function createRandomPracticeSession(seed?: string): SessionManifest {
  return generateRandomPracticeManifest(seed);
}
