import {
  computeProvisionalMetrics,
  type ScoreWeights,
} from '../../shared/scoring.ts';
import type { AnomalyEngine } from './anomalyEngine.ts';
import {
  AnomalyRegistry,
  DEFAULT_ANOMALY_REGISTRY,
} from './anomalyDefinitions.ts';
import type {
  AnomalyRuntimeSnapshot,
  ScenarioManifest,
} from './anomalyTypes.ts';
import {
  evaluateHybridReportSync,
  type HybridDeductionEvaluation,
  type RealityEvidenceSnapshot,
} from './hybridDeductionEvaluator.ts';
import type { RejectionReasonCategory } from './naturalLanguageTypes.ts';
import type {
  DraftDeduction,
  LockedDeductionOutcome,
  RealityAnomalyBreakdown,
  RealityEvaluationResult,
  SessionEvaluationSummary,
  SessionMode,
  StableDeclarationOutcome,
} from './sessionTypes.ts';

export type DeductionChoice = {
  readonly id: string;
  readonly label: string;
  readonly supportsLinkedObject?: boolean;
};

export type ReportableObjectOption = {
  readonly objectId: string;
  readonly label: string;
};

export type DeductionSubmission = {
  readonly objectId: string;
  readonly deductionId?: string;
  readonly reportText?: string;
  readonly additionalObjectIds?: readonly string[];
  readonly linkedObjectId?: string;
};

export type DeductionValidationStatus =
  | 'correct'
  | 'incorrect'
  | 'insufficient-evidence'
  | 'duplicate'
  | 'partial-compound'
  | 'confirmed-compound'
  | 'technical-failure';

export type DeductionValidationResult = {
  readonly status: DeductionValidationStatus;
  readonly matchedAnomalyId: string | null;
  readonly feedbackMessage: string;
  readonly rejectionCategory?: RejectionReasonCategory;
};

export const REPORTABLE_OBJECTS: readonly ReportableObjectOption[] = [
  { objectId: 'mirror', label: 'Wall Mirror' },
  { objectId: 'clock', label: 'Wall Clock' },
  { objectId: 'television', label: 'Television' },
  { objectId: 'lamp', label: 'Table Lamp' },
  { objectId: 'wardrobe', label: 'Tall Wardrobe' },
  { objectId: 'door', label: 'Bedroom Door' },
  { objectId: 'window', label: 'Bedroom Window' },
  { objectId: 'bed', label: 'Bed & Pillow' },
  { objectId: 'desk', label: 'Desk & Items' },
  { objectId: 'chair', label: 'Desk Chair' },
  { objectId: 'notebook', label: 'Notebook' },
  { objectId: 'room', label: 'Multiple / Entire Room' },
];

/**
 * Plausible player-facing abnormal behavior choices per object.
 * Always shows the full neutral set so the UI never leaks which anomaly is active.
 */
export const PLAUSIBLE_DEDUCTIONS_BY_OBJECT: Readonly<
  Record<string, readonly DeductionChoice[]>
> = {
  mirror: [
    {
      id: 'mirror:independent-reflection',
      label: 'The reflection moves independently of the character.',
    },
    {
      id: 'mirror:missing-reflection',
      label: 'The character disappears from the mirror surface.',
    },
    {
      id: 'mirror:wrong-room',
      label: 'The mirror reflects a different room layout.',
    },
  ],
  clock: [
    {
      id: 'clock:running-backwards',
      label: 'The clock is running backwards.',
    },
    {
      id: 'clock:frozen-hands',
      label: 'The clock hands are completely frozen.',
    },
    {
      id: 'compound:time-infection',
      label: 'Reversed time is causing other objects to undo previous actions.',
      supportsLinkedObject: true,
    },
  ],
  television: [
    {
      id: 'television:impossible-room',
      label:
        'The television displays an impossible version of the room containing another character.',
    },
    {
      id: 'television:powers-on-alone',
      label: 'The television switches itself on without interaction.',
    },
    {
      id: 'television:cannot-power-off',
      label: 'The television refuses to turn off once powered on.',
    },
  ],
  lamp: [
    {
      id: 'lamp:wrong-shadow',
      label: 'The shadow points towards the light source.',
    },
    {
      id: 'lamp:flickering-unlit',
      label: 'The lamp casts light while switched off.',
    },
    {
      id: 'compound:time-infection',
      label: 'Reversed time is causing other objects to undo previous actions.',
      supportsLinkedObject: true,
    },
  ],
  wardrobe: [
    {
      id: 'wardrobe:nested-copies',
      label: 'The wardrobe contains impossibly nested copies of itself.',
    },
    {
      id: 'wardrobe:empty-void',
      label: 'The wardrobe opens onto a featureless void.',
    },
    {
      id: 'compound:time-infection',
      label: 'Reversed time is causing other objects to undo previous actions.',
      supportsLinkedObject: true,
    },
  ],
  door: [
    {
      id: 'door:loops-to-room',
      label: 'The doorway leads visually back into the same room.',
    },
    {
      id: 'door:sealed-shut',
      label: 'The door frame is fused seamlessly into the wall.',
    },
    {
      id: 'door:missing-handle',
      label: 'The door hardware disappears upon approach.',
    },
  ],
  window: [
    {
      id: 'window:upside-down',
      label: 'The world outside the window is upside down.',
    },
    {
      id: 'window:night-shift',
      label: 'The exterior shifts abruptly to pitch-black night.',
    },
    {
      id: 'window:wrong-reflection',
      label: 'Shapes outside mimic the character inside.',
    },
  ],
  bed: [
    {
      id: 'bed:changing-pillow-note',
      label:
        'The note underneath the pillow changes in response to repeated interactions.',
    },
    {
      id: 'bed:unmakes-itself',
      label: 'The bedding rearranges itself when unattended.',
    },
    {
      id: 'bed:wrong-size',
      label: 'The bed changes length across inspections.',
    },
  ],
  desk: [
    {
      id: 'desk:rearranges-unobserved',
      label:
        'Desk items change position whenever the character stops observing them.',
    },
    {
      id: 'desk:items-duplicating',
      label: 'Extra mugs and notebooks appear on the desk.',
    },
    {
      id: 'desk:drawer-locked',
      label: 'Desk objects disappear permanently when touched.',
    },
  ],
  chair: [
    {
      id: 'chair:relocates-unobserved',
      label: 'The chair relocates independently when unobserved.',
    },
    {
      id: 'lamp:wrong-shadow',
      label: 'The shadow points towards the light source.',
    },
    {
      id: 'chair:blocks-walkway',
      label: 'The chair slides actively across the floor while watched.',
    },
  ],
  notebook: [
    {
      id: 'notebook:unexplained-entry',
      label:
        'The investigation notebook contains an entry the player did not record.',
    },
    {
      id: 'notebook:erases-history',
      label: 'Recorded interactions vanish from the notebook.',
    },
    {
      id: 'notebook:wrong-room-name',
      label: 'The log references a different environment.',
    },
  ],
};

/**
 * Evaluates a deduction against captured runtime snapshots and an explicit set of
 * already-resolved anomaly IDs. Shared by both immediate practice feedback and
 * end-of-reality locked evaluations.
 */
export function validateDeductionAgainstSnapshots(
  submission: DeductionSubmission,
  snapshots: readonly AnomalyRuntimeSnapshot[],
  resolvedIds: ReadonlySet<string>,
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): DeductionValidationResult {
  // 1. Check compound anomaly A12 first when submitting compound deduction or partial symptoms
  const compoundSnap = snapshots.find((s) => s.id === 'A12');
  if (compoundSnap !== undefined) {
    const compoundDef = registry.get('A12');
    if (
      compoundDef !== undefined &&
      compoundDef.targetObjectIds.includes(submission.objectId)
    ) {
      if (compoundSnap.lifecycle === 'resolved' || resolvedIds.has('A12')) {
        return {
          status: 'duplicate',
          matchedAnomalyId: 'A12',
          feedbackMessage: 'This compound anomaly has already been resolved.',
        };
      }

      if (submission.deductionId === compoundDef.acceptableDeductionId) {
        const hasValidLink =
          submission.linkedObjectId !== undefined &&
          submission.linkedObjectId !== submission.objectId &&
          compoundDef.targetObjectIds.includes(submission.linkedObjectId);

        if (!compoundSnap.symptomVisible) {
          return {
            status: 'insufficient-evidence',
            matchedAnomalyId: 'A12',
            feedbackMessage:
              'Observe both the reversed clock and an object undoing your action before linking them.',
          };
        }

        if (!hasValidLink) {
          return {
            status: 'partial-compound',
            matchedAnomalyId: 'A12',
            feedbackMessage:
              'Select the second connected object (e.g. Clock + Lamp or Wardrobe) to confirm the compound cause.',
          };
        }

        return {
          status: 'confirmed-compound',
          matchedAnomalyId: 'A12',
          feedbackMessage:
            'Confirmed compound discovery: reversed time is causing objects to undo earlier actions.',
        };
      }

      // Reporting reversed clock alone on A12 yields partial compound discovery
      if (
        submission.objectId === 'clock' &&
        submission.deductionId === 'clock:running-backwards'
      ) {
        if (compoundSnap.lifecycle === 'configured') {
          return {
            status: 'insufficient-evidence',
            matchedAnomalyId: 'A12',
            feedbackMessage:
              'Insufficient observable evidence. Observe the clock closely first.',
          };
        }
        return {
          status: 'partial-compound',
          matchedAnomalyId: 'A12',
          feedbackMessage:
            'Partial discovery: the clock is indeed backwards, but something else in the room may be connected.',
        };
      }
    }
  }

  // 2. Standard single/multi-target anomaly matching
  for (const snap of snapshots) {
    if (snap.id === 'A12') continue;
    const def = registry.get(snap.id);
    if (def === undefined) continue;

    if (!def.targetObjectIds.includes(submission.objectId)) continue;
    if (def.acceptableDeductionId !== submission.deductionId) continue;

    if (snap.lifecycle === 'resolved' || resolvedIds.has(def.id)) {
      return {
        status: 'duplicate',
        matchedAnomalyId: def.id,
        feedbackMessage:
          'This anomaly has already been discovered and resolved.',
      };
    }

    if (!snap.symptomVisible) {
      return {
        status: 'insufficient-evidence',
        matchedAnomalyId: def.id,
        feedbackMessage:
          'You have not yet triggered or observed sufficient abnormal behaviour on this object.',
      };
    }

    return {
      status: 'correct',
      matchedAnomalyId: def.id,
      feedbackMessage: `Confirmed discovery: ${def.symptomSummary}`,
    };
  }

  return {
    status: 'incorrect',
    matchedAnomalyId: null,
    feedbackMessage:
      'No active anomaly matches that object and behaviour. Keep observing.',
  };
}

/**
 * Pure, deterministic prototype deduction validation against live AnomalyEngine state.
 * Used for explicit practice / tutorial / developer immediate feedback.
 */
export function validateDeduction(
  submission: DeductionSubmission,
  engine: AnomalyEngine,
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): DeductionValidationResult {
  const snapshots = engine.getSnapshots();
  const resolved = new Set(
    snapshots.filter((s) => s.lifecycle === 'resolved').map((s) => s.id)
  );
  return validateDeductionAgainstSnapshots(
    submission,
    snapshots,
    resolved,
    registry
  );
}

export function getReportableObjectLabel(objectId: string): string {
  return (
    REPORTABLE_OBJECTS.find((o) => o.objectId === objectId)?.label ?? objectId
  );
}

export function getDeductionChoiceLabel(
  objectId: string,
  deductionId: string
): string {
  const list = PLAUSIBLE_DEDUCTIONS_BY_OBJECT[objectId] ?? [];
  return list.find((c) => c.id === deductionId)?.label ?? deductionId;
}

export type EvaluateRealityInput = {
  readonly realityIndex: number;
  readonly realityLabel: string;
  readonly scenario: ScenarioManifest;
  readonly durationUsedSeconds: number;
  readonly timedOut: boolean;
  readonly declaredStable: boolean;
  readonly drafts: readonly DraftDeduction[];
  readonly anomalySnapshots: readonly AnomalyRuntimeSnapshot[];
  readonly registry?: AnomalyRegistry;
  readonly interpretations?: ReadonlyMap<string, HybridDeductionEvaluation>;
};

export function buildEvidenceSnapshot(
  snapshots: readonly AnomalyRuntimeSnapshot[],
  registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
): RealityEvidenceSnapshot {
  return {
    isAnomalousReality: snapshots.length > 0,
    activeAnomalies: snapshots.map((snap) => {
      const def = registry.get(snap.id);
      return {
        anomalyId: snap.id,
        deductionId: def?.acceptableDeductionId ?? `${snap.id}:unknown`,
        observable: snap.symptomVisible || snap.lifecycle === 'resolved',
        active:
          snap.lifecycle !== 'configured' && snap.lifecycle !== 'deactivated',
        ...(def !== undefined ? { linkedObjectIds: def.targetObjectIds } : {}),
      };
    }),
  };
}

function mapHybridOutcomeToValidation(
  hybrid: HybridDeductionEvaluation,
  resolvedIds: ReadonlySet<string>,
  compoundSymptomTags: Set<string>,
  reportedObjectId: string,
  snapshots: readonly AnomalyRuntimeSnapshot[]
): DeductionValidationResult {
  const matchedId = hybrid.matchedAnomalyId;
  const matchedSnap =
    matchedId !== null ? snapshots.find((s) => s.id === matchedId) : undefined;
  const alreadyResolved =
    matchedId !== null &&
    (resolvedIds.has(matchedId) || matchedSnap?.lifecycle === 'resolved');

  if (hybrid.outcome === 'technical_failure') {
    return {
      status: 'technical-failure',
      matchedAnomalyId: null,
      feedbackMessage: hybrid.groundedExplanation,
      rejectionCategory: 'technical_failure',
    };
  }

  if (alreadyResolved && hybrid.outcome === 'full') {
    return {
      status: 'duplicate',
      matchedAnomalyId: matchedId,
      feedbackMessage: 'You already reported this finding.',
      rejectionCategory: 'duplicate',
    };
  }

  if (hybrid.outcome === 'partial_compound' && matchedId !== null) {
    const symptomKey =
      hybrid.matchedSymptomTag === 'clock-backward'
        ? 'clock-backward'
        : `auto-revert:${reportedObjectId}`;
    if (alreadyResolved || compoundSymptomTags.has(symptomKey)) {
      return {
        status: 'duplicate',
        matchedAnomalyId: matchedId,
        feedbackMessage: 'You already reported this finding.',
        rejectionCategory: 'duplicate',
      };
    }
    compoundSymptomTags.add(symptomKey);
    return {
      status: 'partial-compound',
      matchedAnomalyId: matchedId,
      feedbackMessage: hybrid.groundedExplanation,
    };
  }

  switch (hybrid.outcome) {
    case 'full':
      return {
        status: matchedId === 'A12' ? 'confirmed-compound' : 'correct',
        matchedAnomalyId: matchedId,
        feedbackMessage: hybrid.groundedExplanation,
      };
    case 'partial_compound':
      return {
        status: 'partial-compound',
        matchedAnomalyId: matchedId,
        feedbackMessage: hybrid.groundedExplanation,
      };
    case 'insufficient_evidence':
      return {
        status: 'insufficient-evidence',
        matchedAnomalyId: matchedId,
        feedbackMessage: hybrid.groundedExplanation,
        rejectionCategory: 'insufficient_evidence',
      };
    case 'too_vague':
    case 'contradicted':
    case 'incorrect':
      return {
        status: 'incorrect',
        matchedAnomalyId: null,
        feedbackMessage: hybrid.groundedExplanation,
        ...(hybrid.rejectionCategory !== undefined
          ? { rejectionCategory: hybrid.rejectionCategory }
          : {}),
      };
  }
}

/**
 * Evaluates a locked reality submission (both natural-language reports and
 * legacy canonical deduction selections) against its captured evidence snapshot.
 */
export function evaluateRealitySubmission(
  input: EvaluateRealityInput
): RealityEvaluationResult {
  const registry = input.registry ?? DEFAULT_ANOMALY_REGISTRY;
  const wasActuallyStable = input.anomalySnapshots.length === 0;
  const evidenceSnapshot = buildEvidenceSnapshot(
    input.anomalySnapshots,
    registry
  );

  if (input.declaredStable) {
    const stableOutcome: StableDeclarationOutcome = wasActuallyStable
      ? 'correct-stable'
      : 'incorrect-stable';

    const anomalyBreakdown: RealityAnomalyBreakdown[] =
      input.anomalySnapshots.map((snap) => {
        const def = registry.get(snap.id);
        return {
          anomalyId: snap.id,
          internalName: def?.internalName ?? snap.internalName,
          symptomSummary:
            def?.symptomSummary ?? 'Abnormal environmental behaviour.',
          lifecycleAtSubmission: snap.lifecycle,
          symptomVisibleAtSubmission: snap.symptomVisible,
          discovered: false,
          rejectedForInsufficientEvidence: false,
          partialCompoundOnly: false,
        };
      });

    return {
      realityIndex: input.realityIndex,
      realityNumber: input.realityIndex + 1,
      realityLabel: input.realityLabel,
      scenario: input.scenario,
      durationUsedSeconds: input.durationUsedSeconds,
      timedOut: input.timedOut,
      assessmentKind: 'stable',
      declaredStable: true,
      stableOutcome,
      wasActuallyStable,
      lockedDeductions: [],
      anomalyBreakdown,
      correctDeductionCount: 0,
      discoveredCount: 0,
      partialCompoundCount: 0,
      confirmedCompoundCount: 0,
      incorrectCount: 0,
      insufficientEvidenceCount: 0,
      missedCount: anomalyBreakdown.length,
    };
  }

  if (input.drafts.length === 0) {
    const anomalyBreakdown: RealityAnomalyBreakdown[] =
      input.anomalySnapshots.map((snap) => {
        const def = registry.get(snap.id);
        return {
          anomalyId: snap.id,
          internalName: def?.internalName ?? snap.internalName,
          symptomSummary:
            def?.symptomSummary ?? 'Abnormal environmental behaviour.',
          lifecycleAtSubmission: snap.lifecycle,
          symptomVisibleAtSubmission: snap.symptomVisible,
          discovered: false,
          rejectedForInsufficientEvidence: false,
          partialCompoundOnly: false,
        };
      });

    return {
      realityIndex: input.realityIndex,
      realityNumber: input.realityIndex + 1,
      realityLabel: input.realityLabel,
      scenario: input.scenario,
      durationUsedSeconds: input.durationUsedSeconds,
      timedOut: input.timedOut,
      assessmentKind: 'none',
      declaredStable: false,
      stableOutcome: 'none-submitted',
      wasActuallyStable,
      lockedDeductions: [],
      anomalyBreakdown,
      correctDeductionCount: 0,
      discoveredCount: 0,
      partialCompoundCount: 0,
      confirmedCompoundCount: 0,
      incorrectCount: 0,
      insufficientEvidenceCount: 0,
      missedCount: anomalyBreakdown.length,
    };
  }

  const resolvedIds = new Set<string>();
  const partialIds = new Set<string>();
  const compoundSymptomTags = new Set<string>();
  const insufficientIds = new Set<string>();
  const lockedDeductions: LockedDeductionOutcome[] = [];

  let incorrectCount = 0;
  let insufficientEvidenceCount = 0;
  let confirmedCompoundCount = 0;
  let discoveredCount = 0;
  let correctDeductionCount = 0;

  for (const draft of input.drafts) {
    let res: DeductionValidationResult;
    let resolvedDeductionId = draft.deductionId;
    let evaluationMethod: LockedDeductionOutcome['evaluationMethod'];
    let evaluationState: LockedDeductionOutcome['evaluationState'];

    if (draft.reportText.trim().length > 0) {
      const hybrid =
        input.interpretations?.get(draft.id) ??
        evaluateHybridReportSync({
          objectId: draft.objectId,
          ...(draft.additionalObjectIds !== undefined
            ? { additionalObjectIds: draft.additionalObjectIds }
            : draft.linkedObjectId !== undefined
              ? { additionalObjectIds: [draft.linkedObjectId] }
              : {}),
          text: draft.reportText,
          evidence: evidenceSnapshot,
        });
      res = mapHybridOutcomeToValidation(
        hybrid,
        resolvedIds,
        compoundSymptomTags,
        draft.objectId,
        input.anomalySnapshots
      );
      resolvedDeductionId = hybrid.canonicalDeductionId ?? draft.deductionId;
      evaluationMethod = hybrid.languageResult.method;
      evaluationState = hybrid.evaluationState;
    } else {
      res = validateDeductionAgainstSnapshots(
        {
          objectId: draft.objectId,
          deductionId: draft.deductionId,
          ...(draft.linkedObjectId !== undefined
            ? { linkedObjectId: draft.linkedObjectId }
            : {}),
        },
        input.anomalySnapshots,
        resolvedIds,
        registry
      );
      evaluationMethod = 'deterministic';
      evaluationState = 'evaluated';
    }

    let suppressedDuplicateCredit = false;
    if (res.status === 'correct' && res.matchedAnomalyId !== null) {
      resolvedIds.add(res.matchedAnomalyId);
      discoveredCount += 1;
      correctDeductionCount += 1;
    } else if (
      res.status === 'confirmed-compound' &&
      res.matchedAnomalyId !== null
    ) {
      resolvedIds.add(res.matchedAnomalyId);
      confirmedCompoundCount += 1;
      discoveredCount += 1;
      correctDeductionCount += 1;
    } else if (
      res.status === 'partial-compound' &&
      res.matchedAnomalyId !== null
    ) {
      partialIds.add(res.matchedAnomalyId);
      correctDeductionCount += 1;
    } else if (res.status === 'insufficient-evidence') {
      insufficientEvidenceCount += 1;
      if (res.matchedAnomalyId !== null) {
        insufficientIds.add(res.matchedAnomalyId);
      }
    } else if (res.status === 'incorrect') {
      incorrectCount += 1;
    } else if (res.status === 'duplicate') {
      suppressedDuplicateCredit = true;
    }

    lockedDeductions.push({
      draftId: draft.id,
      objectId: draft.objectId,
      objectLabel: getReportableObjectLabel(draft.objectId),
      ...(draft.additionalObjectIds !== undefined
        ? { additionalObjectIds: draft.additionalObjectIds }
        : {}),
      reportText: draft.reportText,
      deductionId: resolvedDeductionId,
      deductionLabel:
        draft.reportText.trim().length > 0
          ? draft.reportText
          : getDeductionChoiceLabel(draft.objectId, draft.deductionId),
      ...(draft.linkedObjectId !== undefined
        ? { linkedObjectId: draft.linkedObjectId }
        : {}),
      status: res.status,
      matchedAnomalyId: res.matchedAnomalyId,
      feedbackMessage: res.feedbackMessage,
      ...(res.rejectionCategory !== undefined
        ? { rejectionCategory: res.rejectionCategory }
        : {}),
      suppressedDuplicateCredit,
      ...(evaluationMethod !== undefined ? { evaluationMethod } : {}),
      ...(evaluationState !== undefined ? { evaluationState } : {}),
    });
  }

  // Only count partial compounds if the same compound anomaly wasn't also confirmed
  const partialCompoundCount = [...partialIds].filter(
    (id) => !resolvedIds.has(id)
  ).length;

  const anomalyBreakdown: RealityAnomalyBreakdown[] =
    input.anomalySnapshots.map((snap) => {
      const def = registry.get(snap.id);
      const discovered = resolvedIds.has(snap.id);
      const partialOnly = !discovered && partialIds.has(snap.id);
      const rejectedForInsufficientEvidence =
        !discovered && !partialOnly && insufficientIds.has(snap.id);
      return {
        anomalyId: snap.id,
        internalName: def?.internalName ?? snap.internalName,
        symptomSummary:
          def?.symptomSummary ?? 'Abnormal environmental behaviour.',
        lifecycleAtSubmission: snap.lifecycle,
        symptomVisibleAtSubmission: snap.symptomVisible,
        discovered,
        rejectedForInsufficientEvidence,
        partialCompoundOnly: partialOnly,
      };
    });

  const missedCount = anomalyBreakdown.filter(
    (a) => !a.discovered && !a.partialCompoundOnly
  ).length;

  return {
    realityIndex: input.realityIndex,
    realityNumber: input.realityIndex + 1,
    realityLabel: input.realityLabel,
    scenario: input.scenario,
    durationUsedSeconds: input.durationUsedSeconds,
    timedOut: input.timedOut,
    assessmentKind: 'deductions',
    declaredStable: false,
    stableOutcome: 'not-applicable',
    wasActuallyStable,
    lockedDeductions,
    anomalyBreakdown,
    correctDeductionCount,
    discoveredCount,
    partialCompoundCount,
    confirmedCompoundCount,
    incorrectCount,
    insufficientEvidenceCount,
    missedCount,
  };
}

/**
 * Aggregates per-reality locked results into an end-of-investigation summary.
 */
export function aggregateSessionEvaluation(params: {
  readonly sessionId: string;
  readonly sessionLabel: string;
  readonly mode: SessionMode;
  readonly status: 'completed' | 'abandoned';
  readonly totalRealities: number;
  readonly totalInvestigationSeconds: number;
  readonly realityResults: readonly RealityEvaluationResult[];
  readonly weights?: ScoreWeights;
}): SessionEvaluationSummary {
  let correctDiscoveries = 0;
  let correctDeductionReports = 0;
  let incorrectDeductions = 0;
  let insufficientEvidenceDeductions = 0;
  let partialCompounds = 0;
  let confirmedCompounds = 0;
  let missedAnomalies = 0;
  let correctStableDeclarations = 0;
  let incorrectStableDeclarations = 0;
  let noAssessmentCount = 0;

  let technicalFailures = 0;
  for (const r of params.realityResults) {
    correctDiscoveries += r.discoveredCount;
    correctDeductionReports += r.correctDeductionCount;
    incorrectDeductions += r.incorrectCount;
    insufficientEvidenceDeductions += r.insufficientEvidenceCount;
    partialCompounds += r.partialCompoundCount;
    confirmedCompounds += r.confirmedCompoundCount;
    missedAnomalies += r.missedCount;
    for (const d of r.lockedDeductions) {
      if (d.status === 'technical-failure') {
        technicalFailures += 1;
      }
    }

    if (r.stableOutcome === 'correct-stable') {
      correctStableDeclarations += 1;
    } else if (r.stableOutcome === 'incorrect-stable') {
      incorrectStableDeclarations += 1;
    } else if (r.assessmentKind === 'none') {
      noAssessmentCount += 1;
    }
  }

  let maxPossibleOpportunities = 0;
  for (const r of params.realityResults) {
    maxPossibleOpportunities += Math.max(1, r.anomalyBreakdown.length);
  }
  if (params.totalRealities > params.realityResults.length) {
    maxPossibleOpportunities +=
      params.totalRealities - params.realityResults.length;
  }

  const provisionalMetrics = computeProvisionalMetrics(
    {
      fullDiscoveries: correctDiscoveries,
      partialCompounds,
      correctStableRealities: correctStableDeclarations,
      acceptedDeductionReports: correctDeductionReports,
      incorrectSubmissions: incorrectDeductions,
      insufficientEvidenceSubmissions: insufficientEvidenceDeductions,
      incorrectStableRealities: incorrectStableDeclarations,
      maxPossibleOpportunities,
      technicalFailures,
    },
    missedAnomalies,
    params.weights
  );

  const accuracyPercent = provisionalMetrics.accuracyPercent ?? 0;

  return {
    sessionId: params.sessionId,
    sessionLabel: params.sessionLabel,
    mode: params.mode,
    status: params.status,
    realitiesCompleted: params.realityResults.length,
    totalRealities: params.totalRealities,
    totalInvestigationSeconds: params.totalInvestigationSeconds,
    correctDiscoveries,
    incorrectDeductions,
    insufficientEvidenceDeductions,
    partialCompounds,
    confirmedCompounds,
    missedAnomalies,
    correctStableDeclarations,
    incorrectStableDeclarations,
    noAssessmentCount,
    accuracyPercent,
    provisionalMetrics,
    realityResults: params.realityResults,
  };
}
