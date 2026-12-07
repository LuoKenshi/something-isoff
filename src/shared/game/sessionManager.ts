import { normalReality } from './realityBaseline.ts';
import {
  DEFAULT_ANOMALY_REGISTRY,
  type AnomalyRegistry,
} from './anomalyDefinitions.ts';
import type { AnomalyEngine } from './anomalyEngine.ts';
import type { AnomalyRuntimeSnapshot } from './anomalyTypes.ts';
import {
  aggregateSessionEvaluation,
  buildEvidenceSnapshot,
  evaluateRealitySubmission,
  type DeductionSubmission,
} from './deduction.ts';
import { normalizeReportText } from '../evaluation/textNormalization.ts';
import {
  evaluateHybridReportAsync,
  type HybridDeductionEvaluation,
} from '../evaluation/hybridDeductionEvaluator.ts';
import type { AiEvaluationProvider } from '../evaluation/naturalLanguageTypes.ts';
import { SCENARIO_NORMAL } from './scenarios.ts';
import { SESSION_STANDARD_THREE } from './sessionManifests.ts';
import type {
  DraftDeduction,
  RealityConfig,
  RealityEvaluationResult,
  SessionActionResult,
  SessionEvaluationSummary,
  SessionManifest,
  SessionSnapshot,
  SessionState,
} from './sessionTypes.ts';

export type SessionManagerCallbacks = {
  readonly onLoadScenario?: (
    manifest: SessionManifest['realities'][number]['scenario'],
    phase: 'tutorial' | 'orientation' | 'investigating'
  ) => void;
  readonly onStateChanged?: (
    previousState: SessionState,
    nextState: SessionState
  ) => void;
  readonly onTransitionStarted?: (
    fromRealityIndex: number,
    toRealityIndex: number
  ) => void;
  readonly onTransitionCompleted?: (realityIndex: number) => void;
  readonly onSessionCompleted?: (summary: SessionEvaluationSummary) => void;
};

function normalizedAdditionalSet(ids?: readonly string[]): string {
  if (ids === undefined || ids.length === 0) return '';
  return [...new Set(ids)].sort().join(',');
}

export function areDeductionsEqual(
  a: Pick<
    DeductionSubmission,
    | 'objectId'
    | 'deductionId'
    | 'linkedObjectId'
    | 'reportText'
    | 'additionalObjectIds'
  >,
  b: Pick<
    DeductionSubmission,
    | 'objectId'
    | 'deductionId'
    | 'linkedObjectId'
    | 'reportText'
    | 'additionalObjectIds'
  >
): boolean {
  const aText = (a.reportText ?? '').trim();
  const bText = (b.reportText ?? '').trim();
  if (aText.length > 0 || bText.length > 0) {
    return (
      a.objectId === b.objectId &&
      normalizedAdditionalSet(a.additionalObjectIds) ===
        normalizedAdditionalSet(b.additionalObjectIds) &&
      normalizeReportText(aText).normalizedText ===
        normalizeReportText(bText).normalizedText
    );
  }
  return (
    a.objectId === b.objectId &&
    (a.deductionId ?? '') === (b.deductionId ?? '') &&
    (a.linkedObjectId ?? undefined) === (b.linkedObjectId ?? undefined)
  );
}

/**
 * Pure TypeScript state machine controlling multi-reality progression,
 * orientation, timing, frozen deduction finalisation, draft deductions,
 * stable declarations, transitions, evaluation locking, abandonment, and resets.
 */
export class InvestigationSessionManager {
  private manifest: SessionManifest;
  private readonly registry: AnomalyRegistry;
  private callbacks: SessionManagerCallbacks;

  private state: SessionState = 'ready';
  private currentRealityIndex = 0;
  private pendingNextRealityIndex: number | null = null;

  private orientationRemainingSeconds: number | null = null;
  private realityElapsedSeconds = 0;
  private realityRemainingSeconds: number | null = null;
  private finalizingRemainingSeconds = 0;
  private totalInvestigationSeconds = 0;
  private transitionRemainingSeconds = 0;
  private paused = false;
  private reportWriting = false;

  private draftSequence = 0;
  private draftsByReality = new Map<number, DraftDeduction[]>();
  private stableByReality = new Map<number, boolean>();
  private frozenSnapshotsByReality = new Map<
    number,
    readonly AnomalyRuntimeSnapshot[]
  >();
  private lockedResults: RealityEvaluationResult[] = [];
  private finalSummary: SessionEvaluationSummary | null = null;
  private evaluationGeneration = 0;
  private evaluationInProgress = false;
  private readonly completedInterpretations = new Map<
    string,
    HybridDeductionEvaluation
  >();

  /** Only locked, completed investigations may invoke the optional interpreter.
   * Reuses the original evidence and scoring pipeline; retries only pending work.
   * A reset invalidates late network replies before they can affect a new run. */
  async evaluateCompletedSession(
    provider: AiEvaluationProvider
  ): Promise<SessionEvaluationSummary | null> {
    if (
      this.state !== 'completed' ||
      this.manifest.mode !== 'standard' ||
      this.evaluationInProgress
    )
      return null;
    const generation = this.evaluationGeneration;
    this.evaluationInProgress = true;
    const updated: RealityEvaluationResult[] = [];
    try {
      for (const result of this.lockedResults) {
        const snapshots =
          this.frozenSnapshotsByReality.get(result.realityIndex) ?? [];
        const drafts = this.draftsByReality.get(result.realityIndex) ?? [];
        const interpretations = new Map<string, HybridDeductionEvaluation>();
        for (const draft of drafts) {
          if (!draft.reportText.trim()) continue;
          const cached = this.completedInterpretations.get(draft.id);
          const interpretation =
            cached?.evaluationState !== 'pending_retry' && cached !== undefined
              ? cached
              : await evaluateHybridReportAsync({
                  objectId: draft.objectId,
                  text: draft.reportText,
                  additionalObjectIds:
                    draft.additionalObjectIds ??
                    (draft.linkedObjectId ? [draft.linkedObjectId] : []),
                  evidence: buildEvidenceSnapshot(snapshots, this.registry),
                  aiProvider: provider,
                });
          if (generation !== this.evaluationGeneration) return null;
          this.completedInterpretations.set(draft.id, interpretation);
          interpretations.set(draft.id, interpretation);
        }
        updated.push(
          evaluateRealitySubmission({
            realityIndex: result.realityIndex,
            realityLabel: result.realityLabel,
            scenario: result.scenario,
            durationUsedSeconds: result.durationUsedSeconds,
            timedOut: result.timedOut,
            declaredStable: result.declaredStable,
            drafts,
            anomalySnapshots: snapshots,
            registry: this.registry,
            interpretations,
          })
        );
      }
      if (generation !== this.evaluationGeneration) return null;
      this.lockedResults = updated;
      this.finalSummary = aggregateSessionEvaluation({
        sessionId: this.manifest.id,
        sessionLabel: this.manifest.label,
        mode: this.manifest.mode,
        status: 'completed',
        totalRealities: this.manifest.realities.length,
        totalInvestigationSeconds: this.totalInvestigationSeconds,
        realityResults: updated,
      });
      return this.finalSummary;
    } finally {
      if (generation === this.evaluationGeneration)
        this.evaluationInProgress = false;
    }
  }

  constructor(
    initialManifest: SessionManifest = SESSION_STANDARD_THREE,
    registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY,
    callbacks: SessionManagerCallbacks = {}
  ) {
    this.manifest = initialManifest;
    this.registry = registry;
    this.callbacks = callbacks;
  }

  setCallbacks(callbacks: SessionManagerCallbacks): void {
    this.callbacks = callbacks;
  }

  getState(): SessionState {
    return this.state;
  }

  checkpoint() {
    return {
      state: this.state,
      currentRealityIndex: this.currentRealityIndex,
      pendingNextRealityIndex: this.pendingNextRealityIndex,
      orientationRemainingSeconds: this.orientationRemainingSeconds,
      realityElapsedSeconds: this.realityElapsedSeconds,
      realityRemainingSeconds: this.realityRemainingSeconds,
      finalizingRemainingSeconds: this.finalizingRemainingSeconds,
      totalInvestigationSeconds: this.totalInvestigationSeconds,
      transitionRemainingSeconds: this.transitionRemainingSeconds,
      draftSequence: this.draftSequence,
      lockedResults: this.lockedResults,
      draftsByReality: [...this.draftsByReality.entries()],
      stableByReality: [...this.stableByReality.entries()],
      frozenSnapshotsByReality: [...this.frozenSnapshotsByReality.entries()],
    };
  }
  resume(saved: ReturnType<InvestigationSessionManager['checkpoint']>) {
    this.state = saved.state;
    this.currentRealityIndex = saved.currentRealityIndex;
    this.pendingNextRealityIndex = saved.pendingNextRealityIndex;
    this.orientationRemainingSeconds = saved.orientationRemainingSeconds;
    this.realityElapsedSeconds = saved.realityElapsedSeconds;
    const duration = this.getCurrentRealityConfig()?.durationSeconds;
    this.realityRemainingSeconds =
      saved.realityRemainingSeconds === null || duration === undefined
        ? saved.realityRemainingSeconds
        : Math.min(
            saved.realityRemainingSeconds,
            Math.max(0, duration - saved.realityElapsedSeconds)
          );
    this.finalizingRemainingSeconds = saved.finalizingRemainingSeconds;
    this.totalInvestigationSeconds = saved.totalInvestigationSeconds;
    this.transitionRemainingSeconds = saved.transitionRemainingSeconds;
    this.draftSequence = saved.draftSequence;
    this.lockedResults = saved.lockedResults;
    this.draftsByReality = new Map(saved.draftsByReality);
    this.stableByReality = new Map(saved.stableByReality);
    this.frozenSnapshotsByReality = new Map(saved.frozenSnapshotsByReality);
    const phase =
      this.state === 'orientation' ? 'orientation' : 'investigating';
    this.callbacks.onLoadScenario?.(this.getSnapshot().currentScenario, phase);
    if (
      saved.state === 'reality_transition' &&
      saved.pendingNextRealityIndex !== null
    ) {
      this.callbacks.onTransitionStarted?.(
        saved.currentRealityIndex,
        saved.pendingNextRealityIndex
      );
    }
  }

  getManifest(): SessionManifest {
    return this.manifest;
  }

  getSnapshot(): SessionSnapshot {
    const activeReality = this.getCurrentRealityConfig();
    const activeDrafts = this.getDraftsForCurrentReality();
    return {
      state: this.state,
      manifestId: this.manifest.id,
      sessionLabel: this.manifest.label,
      mode: this.manifest.mode,
      currentRealityIndex: this.currentRealityIndex,
      totalRealities: this.manifest.realities.length,
      currentScenario:
        this.state === 'orientation' || this.state === 'ready'
          ? normalReality(activeReality?.scenario ?? SCENARIO_NORMAL)
          : (activeReality?.scenario ?? SCENARIO_NORMAL),
      orientationRemainingSeconds: this.orientationRemainingSeconds,
      realityRemainingSeconds: this.realityRemainingSeconds,
      finalizingRemainingSeconds: this.finalizingRemainingSeconds,
      realityElapsedSeconds: this.realityElapsedSeconds,
      totalInvestigationSeconds: this.totalInvestigationSeconds,
      transitionRemainingSeconds: this.transitionRemainingSeconds,
      paused: this.isPaused(),
      draftCount: activeDrafts.length,
      maxDeductionsPerReality: this.manifest.maxDeductionsPerReality,
      declaredStable: this.isCurrentRealityDeclaredStable(),
      completedRealitiesCount: this.lockedResults.length,
    };
  }

  getCurrentRealityConfig(): RealityConfig | undefined {
    return this.manifest.realities[this.currentRealityIndex];
  }

  getDraftsForCurrentReality(): readonly DraftDeduction[] {
    return this.draftsByReality.get(this.currentRealityIndex) ?? [];
  }

  isCurrentRealityDeclaredStable(): boolean {
    return this.stableByReality.get(this.currentRealityIndex) ?? false;
  }

  getLockedResults(): readonly RealityEvaluationResult[] {
    return this.lockedResults;
  }

  getFinalSummary(): SessionEvaluationSummary | null {
    return this.finalSummary;
  }

  /**
   * Starts a fresh session from the provided manifest.
   * Clears any prior drafts, evaluations, and timers.
   */
  startSession(manifest: SessionManifest = this.manifest): SessionActionResult {
    this.manifest = manifest;
    this.resetInternalState();

    if (manifest.mode === 'tutorial') {
      this.currentRealityIndex = 0;
      this.realityRemainingSeconds = null;
      this.transitionTo('tutorial');
      this.callbacks.onLoadScenario?.(
        manifest.realities[0]?.scenario ?? SCENARIO_NORMAL,
        'tutorial'
      );
      return { ok: true };
    }

    this.enterPreparationOrReality(0);
    return { ok: true };
  }

  /**
   * Ends Look around preparation and begins Reality 01 cleanly.
   */
  finishOrientation(): SessionActionResult {
    if (this.state !== 'orientation') {
      return {
        ok: false,
        reason: `Cannot finish orientation from state ${this.state}.`,
      };
    }

    this.orientationRemainingSeconds = null;
    this.enterReality(this.currentRealityIndex);
    return { ok: true };
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  private menuPaused = false;
  setMenuPaused(paused: boolean): void {
    this.menuPaused = paused;
  }

  setReportWriting(open: boolean): void {
    this.reportWriting = open;
  }

  isPaused(): boolean {
    // Finalization is a deadline, independent of every UI pause reason.
    if (this.state === 'finalizing_deductions') return false;
    return (
      this.paused ||
      this.menuPaused ||
      (this.reportWriting &&
        (this.state === 'investigating' ||
          this.state === 'reviewing_deductions' ||
          this.state === 'tutorial'))
    );
  }

  isExplorationFrozen(): boolean {
    return (
      this.isPaused() ||
      this.state === 'finalizing_deductions' ||
      this.state === 'reality_transition' ||
      this.state === 'completed' ||
      this.state === 'abandoned'
    );
  }

  private getFinalizingDurationSeconds(): number {
    if (!this.manifest.timingEnabled) return 0;
    return Math.max(0, this.manifest.finalizingDurationSeconds ?? 30);
  }

  /**
   * Freezes exploration for the current reality and enters the dedicated
   * deduction finalisation window (or submits directly if finalizing duration is 0).
   */
  enterFinalizingPhase(
    engine?: AnomalyEngine,
    capturedSnapshots?: readonly AnomalyRuntimeSnapshot[],
    timedOut = false
  ): SessionActionResult {
    if (
      this.state !== 'investigating' &&
      this.state !== 'reviewing_deductions'
    ) {
      return {
        ok: false,
        reason: `Cannot enter finalisation phase from state ${this.state}.`,
      };
    }

    const snapshots =
      capturedSnapshots ?? (engine !== undefined ? engine.getSnapshots() : []);
    this.frozenSnapshotsByReality.set(this.currentRealityIndex, snapshots);
    this.realityRemainingSeconds = 0;

    const finalizingSeconds = this.getFinalizingDurationSeconds();
    if (finalizingSeconds <= 0) {
      return this.lockAndAdvanceReality(timedOut, engine, snapshots);
    }

    this.finalizingRemainingSeconds = finalizingSeconds;
    this.transitionTo('finalizing_deductions');
    return { ok: true };
  }

  /**
   * Advances session timing and triggers automatic transitions / countdown locks.
   * Should be called every frame with clamped delta seconds.
   */
  tick(rawDtSeconds: number, engine?: AnomalyEngine): void {
    if (this.isPaused()) return;
    const dt =
      this.state === 'finalizing_deductions'
        ? Math.max(0, rawDtSeconds)
        : Math.max(0, Math.min(rawDtSeconds, 0.1));
    if (dt <= 0) return;

    switch (this.state) {
      case 'orientation': {
        if (this.orientationRemainingSeconds !== null) {
          this.orientationRemainingSeconds = Math.max(
            0,
            this.orientationRemainingSeconds - dt
          );
          if (this.orientationRemainingSeconds <= 0) {
            this.finishOrientation();
          }
        }
        break;
      }
      case 'tutorial': {
        this.realityElapsedSeconds += dt;
        break;
      }
      case 'investigating':
      case 'reviewing_deductions': {
        this.realityElapsedSeconds += dt;
        this.totalInvestigationSeconds += dt;

        if (
          this.manifest.timingEnabled &&
          this.realityRemainingSeconds !== null
        ) {
          this.realityRemainingSeconds = Math.max(
            0,
            this.realityRemainingSeconds - dt
          );
          if (this.realityRemainingSeconds <= 0) {
            this.enterFinalizingPhase(engine, undefined, true);
          }
        }
        break;
      }
      case 'finalizing_deductions': {
        this.finalizingRemainingSeconds = Math.max(
          0,
          this.finalizingRemainingSeconds - dt
        );
        if (this.finalizingRemainingSeconds <= 0) {
          const frozen = this.frozenSnapshotsByReality.get(
            this.currentRealityIndex
          );
          this.lockAndAdvanceReality(true, engine, frozen);
        }
        break;
      }
      case 'reality_transition': {
        this.transitionRemainingSeconds = Math.max(
          0,
          this.transitionRemainingSeconds - dt
        );
        if (this.transitionRemainingSeconds <= 0) {
          const nextIdx = this.pendingNextRealityIndex;
          this.pendingNextRealityIndex = null;
          if (nextIdx !== null && nextIdx < this.manifest.realities.length) {
            this.enterPreparationOrReality(nextIdx);
            this.callbacks.onTransitionCompleted?.(nextIdx);
          } else {
            this.completeSession();
          }
        }
        break;
      }
      default:
        break;
    }
  }

  private canModifyDrafts(): boolean {
    return (
      this.state === 'investigating' ||
      this.state === 'reviewing_deductions' ||
      this.state === 'finalizing_deductions' ||
      this.state === 'tutorial'
    );
  }

  addDraftDeduction(
    submission: DeductionSubmission
  ):
    | { readonly ok: true; readonly draft: DraftDeduction }
    | { readonly ok: false; readonly reason: string } {
    if (!this.canModifyDrafts()) {
      return {
        ok: false,
        reason: 'Deductions cannot be recorded right now.',
      };
    }

    if (this.isCurrentRealityDeclaredStable()) {
      this.stableByReality.set(this.currentRealityIndex, false);
    }

    const list = this.draftsByReality.get(this.currentRealityIndex) ?? [];
    if (list.length >= this.manifest.maxDeductionsPerReality) {
      return {
        ok: false,
        reason: `Maximum of ${this.manifest.maxDeductionsPerReality} deductions reached for this reality.`,
      };
    }

    if (list.some((existing) => areDeductionsEqual(existing, submission))) {
      return {
        ok: false,
        reason: 'That identical deduction is already saved for this reality.',
      };
    }

    this.draftSequence += 1;
    const rawReportText = (submission.reportText ?? '').trim();
    const additionalObjectIds =
      submission.additionalObjectIds ??
      (submission.linkedObjectId !== undefined
        ? [submission.linkedObjectId]
        : undefined);
    const normalizedText =
      rawReportText.length > 0
        ? normalizeReportText(rawReportText).normalizedText
        : undefined;

    const draft: DraftDeduction = {
      id: `draft-${this.currentRealityIndex}-${this.draftSequence}`,
      objectId: submission.objectId,
      ...(additionalObjectIds !== undefined && additionalObjectIds.length > 0
        ? { additionalObjectIds }
        : {}),
      reportText: rawReportText,
      ...(normalizedText !== undefined ? { normalizedText } : {}),
      deductionId: submission.deductionId ?? '',
      ...(submission.linkedObjectId !== undefined
        ? { linkedObjectId: submission.linkedObjectId }
        : {}),
      createdAtSeconds: this.realityElapsedSeconds,
      updatedAtSeconds: this.realityElapsedSeconds,
    };

    this.draftsByReality.set(this.currentRealityIndex, [...list, draft]);
    return { ok: true, draft };
  }

  updateDraftDeduction(
    draftId: string,
    submission: DeductionSubmission
  ): SessionActionResult {
    if (!this.canModifyDrafts()) {
      return { ok: false, reason: 'Locked realities cannot be edited.' };
    }

    const list = this.draftsByReality.get(this.currentRealityIndex) ?? [];
    const targetIdx = list.findIndex((d) => d.id === draftId);
    const prevDraft = list[targetIdx];
    if (targetIdx < 0 || prevDraft === undefined) {
      return { ok: false, reason: 'Draft deduction not found.' };
    }

    if (
      list.some(
        (existing, idx) =>
          idx !== targetIdx && areDeductionsEqual(existing, submission)
      )
    ) {
      return {
        ok: false,
        reason: 'Another saved deduction already matches that selection.',
      };
    }

    const rawReportText = (submission.reportText ?? '').trim();
    const additionalObjectIds =
      submission.additionalObjectIds ??
      (submission.linkedObjectId !== undefined
        ? [submission.linkedObjectId]
        : undefined);
    const normalizedText =
      rawReportText.length > 0
        ? normalizeReportText(rawReportText).normalizedText
        : undefined;

    const updated: DraftDeduction = {
      id: draftId,
      objectId: submission.objectId,
      ...(additionalObjectIds !== undefined && additionalObjectIds.length > 0
        ? { additionalObjectIds }
        : {}),
      reportText: rawReportText,
      ...(normalizedText !== undefined ? { normalizedText } : {}),
      deductionId: submission.deductionId ?? prevDraft.deductionId,
      ...(submission.linkedObjectId !== undefined
        ? { linkedObjectId: submission.linkedObjectId }
        : {}),
      createdAtSeconds: prevDraft.createdAtSeconds,
      updatedAtSeconds: this.realityElapsedSeconds,
    };

    const nextList = [...list];
    nextList[targetIdx] = updated;
    this.draftsByReality.set(this.currentRealityIndex, nextList);
    this.stableByReality.set(this.currentRealityIndex, false);
    return { ok: true };
  }

  removeDraftDeduction(draftId: string): SessionActionResult {
    if (!this.canModifyDrafts()) {
      return { ok: false, reason: 'Locked realities cannot be modified.' };
    }

    const list = this.draftsByReality.get(this.currentRealityIndex) ?? [];
    const nextList = list.filter((d) => d.id !== draftId);
    if (nextList.length === list.length) {
      return { ok: false, reason: 'Draft deduction not found.' };
    }

    this.draftsByReality.set(this.currentRealityIndex, nextList);
    return { ok: true };
  }

  /**
   * Explicitly sets or clears the "Reality appears stable." declaration.
   * Mutually exclusive with saved deductions: if drafts exist and `clearExistingDrafts`
   * is false, returns an error so callers can confirm before clearing drafts.
   */
  setStableDeclaration(
    declared: boolean,
    clearExistingDrafts = false
  ): SessionActionResult {
    if (!this.canModifyDrafts()) {
      return {
        ok: false,
        reason: 'Stability declaration cannot be modified right now.',
      };
    }

    const drafts = this.draftsByReality.get(this.currentRealityIndex) ?? [];
    if (declared && drafts.length > 0) {
      if (!clearExistingDrafts) {
        return {
          ok: false,
          reason:
            'Remove or replace saved anomaly deductions before declaring reality stable.',
        };
      }
      this.draftsByReality.set(this.currentRealityIndex, []);
    }

    this.stableByReality.set(this.currentRealityIndex, declared);
    return { ok: true };
  }

  openReview(): SessionActionResult {
    if (this.state !== 'investigating' && this.state !== 'tutorial') {
      return {
        ok: false,
        reason: `Cannot open deduction review during ${this.state}.`,
      };
    }
    this.transitionTo('reviewing_deductions');
    return { ok: true };
  }

  closeReview(): SessionActionResult {
    if (this.state !== 'reviewing_deductions') {
      return { ok: false, reason: 'Review screen is not currently open.' };
    }
    this.transitionTo(
      this.manifest.mode === 'tutorial' ? 'tutorial' : 'investigating'
    );
    return { ok: true };
  }

  /**
   * Locks the current reality's assessment, evaluates captured evidence against
   * the current scenario snapshots, and advances to the next reality or completion.
   */
  submitCurrentReality(
    engine?: AnomalyEngine,
    capturedSnapshots?: readonly AnomalyRuntimeSnapshot[]
  ): SessionActionResult {
    if (
      this.state !== 'investigating' &&
      this.state !== 'reviewing_deductions' &&
      this.state !== 'finalizing_deductions' &&
      this.state !== 'tutorial'
    ) {
      return {
        ok: false,
        reason: `Cannot submit reality from state ${this.state}.`,
      };
    }

    const frozen =
      capturedSnapshots ??
      this.frozenSnapshotsByReality.get(this.currentRealityIndex);
    return this.lockAndAdvanceReality(false, engine, frozen);
  }

  /**
   * Applies an authoritative server-verified RealityEvaluationResult (and optional
   * completion summary) cleanly, advancing state or completing the session.
   */
  applyAuthoritativeRealityResult(
    evaluation: RealityEvaluationResult,
    completedSummary?: SessionEvaluationSummary | null
  ): SessionActionResult {
    if (
      this.lockedResults.some((r) => r.realityIndex === evaluation.realityIndex)
    ) {
      return { ok: true };
    }

    this.lockedResults = [...this.lockedResults, evaluation];

    const nextIndex = evaluation.realityIndex + 1;
    if (
      completedSummary === undefined &&
      nextIndex < this.manifest.realities.length
    ) {
      this.pendingNextRealityIndex = nextIndex;
      this.transitionRemainingSeconds = this.manifest.transitionDurationSeconds;
      if (this.transitionRemainingSeconds <= 0) {
        this.pendingNextRealityIndex = null;
        this.enterPreparationOrReality(nextIndex);
        return { ok: true };
      }
      this.transitionTo('reality_transition');
      this.callbacks.onTransitionStarted?.(evaluation.realityIndex, nextIndex);
      return { ok: true };
    }

    if (completedSummary !== null && completedSummary !== undefined) {
      this.paused = false;
      this.reportWriting = false;
      this.menuPaused = false;
      this.pendingNextRealityIndex = null;
      this.finalSummary = completedSummary;
      this.transitionTo('completed');
      this.callbacks.onSessionCompleted?.(completedSummary);
      return { ok: true };
    }

    this.completeSession();
    return { ok: true };
  }

  /**
   * Abandons an active investigation cleanly, returning final summary if any
   * realities were already completed.
   */
  abandonSession(): SessionActionResult {
    if (
      this.state === 'ready' ||
      this.state === 'completed' ||
      this.state === 'abandoned'
    ) {
      return {
        ok: false,
        reason: `Cannot abandon session from state ${this.state}.`,
      };
    }

    this.paused = false;
    this.reportWriting = false;
    this.menuPaused = false;
    this.pendingNextRealityIndex = null;
    this.finalSummary = aggregateSessionEvaluation({
      sessionId: this.manifest.id,
      sessionLabel: this.manifest.label,
      mode: this.manifest.mode,
      status: 'abandoned',
      totalRealities: this.manifest.realities.length,
      totalInvestigationSeconds: this.totalInvestigationSeconds,
      realityResults: this.lockedResults,
    });
    this.transitionTo('abandoned');
    return { ok: true };
  }

  reset(nextManifest?: SessionManifest): void {
    if (nextManifest !== undefined) {
      this.manifest = nextManifest;
    }
    this.resetInternalState();
    this.transitionTo('ready');
  }

  private resetInternalState(): void {
    this.evaluationGeneration += 1;
    this.evaluationInProgress = false;
    this.completedInterpretations.clear();
    this.currentRealityIndex = 0;
    this.pendingNextRealityIndex = null;
    this.orientationRemainingSeconds = null;
    this.realityElapsedSeconds = 0;
    this.realityRemainingSeconds = null;
    this.finalizingRemainingSeconds = 0;
    this.totalInvestigationSeconds = 0;
    this.transitionRemainingSeconds = 0;
    this.paused = false;
    this.reportWriting = false;
    this.menuPaused = false;
    this.draftSequence = 0;
    this.draftsByReality.clear();
    this.stableByReality.clear();
    this.frozenSnapshotsByReality.clear();
    this.lockedResults = [];
    this.finalSummary = null;
  }

  private enterPreparationOrReality(realityIndex: number): void {
    const config = this.manifest.realities[realityIndex];
    if (config === undefined) return this.completeSession();
    if (
      this.manifest.mode === 'standard' &&
      (this.manifest.preparationUntimed === true ||
        this.manifest.orientationDurationSeconds > 0)
    ) {
      this.currentRealityIndex = realityIndex;
      this.realityElapsedSeconds = 0;
      this.realityRemainingSeconds = null;
      this.finalizingRemainingSeconds = 0;
      this.orientationRemainingSeconds = null;
      this.reportWriting = false;
      this.menuPaused = false;
      this.transitionTo('orientation');
      this.callbacks.onLoadScenario?.(
        normalReality(config.scenario),
        'orientation'
      );
    } else {
      this.enterReality(realityIndex);
    }
  }

  private enterReality(realityIndex: number): void {
    const config = this.manifest.realities[realityIndex];
    if (config === undefined) {
      this.completeSession();
      return;
    }

    this.currentRealityIndex = realityIndex;
    this.realityElapsedSeconds = 0;
    this.finalizingRemainingSeconds = 0;
    this.realityRemainingSeconds = this.manifest.timingEnabled
      ? config.durationSeconds
      : null;

    this.transitionTo('investigating');
    this.callbacks.onLoadScenario?.(config.scenario, 'investigating');
  }

  private lockAndAdvanceReality(
    timedOut: boolean,
    engine?: AnomalyEngine,
    capturedSnapshots?: readonly AnomalyRuntimeSnapshot[]
  ): SessionActionResult {
    // Guard against duplicate submission of the same reality index
    if (
      this.lockedResults.some(
        (r) => r.realityIndex === this.currentRealityIndex
      )
    ) {
      return {
        ok: false,
        reason: `Reality ${this.currentRealityIndex + 1} has already been locked.`,
      };
    }

    const config = this.manifest.realities[this.currentRealityIndex];
    if (config === undefined) {
      return { ok: false, reason: 'Invalid active reality index.' };
    }

    const snapshots =
      capturedSnapshots ?? (engine !== undefined ? engine.getSnapshots() : []);
    this.frozenSnapshotsByReality.set(this.currentRealityIndex, snapshots);
    const evaluation = evaluateRealitySubmission({
      realityIndex: this.currentRealityIndex,
      realityLabel: config.label,
      scenario: config.scenario,
      durationUsedSeconds: this.realityElapsedSeconds,
      timedOut,
      declaredStable: this.isCurrentRealityDeclaredStable(),
      drafts: this.getDraftsForCurrentReality(),
      anomalySnapshots: snapshots,
      registry: this.registry,
    });

    this.lockedResults = [...this.lockedResults, evaluation];

    const nextIndex = this.currentRealityIndex + 1;
    if (nextIndex < this.manifest.realities.length) {
      this.pendingNextRealityIndex = nextIndex;
      this.transitionRemainingSeconds = this.manifest.transitionDurationSeconds;
      if (this.transitionRemainingSeconds <= 0) {
        this.pendingNextRealityIndex = null;
        this.enterPreparationOrReality(nextIndex);
        return { ok: true };
      }
      this.transitionTo('reality_transition');
      this.callbacks.onTransitionStarted?.(this.currentRealityIndex, nextIndex);
      return { ok: true };
    }

    this.completeSession();
    return { ok: true };
  }

  private completeSession(): void {
    if (this.state === 'completed') return;
    this.paused = false;
    this.reportWriting = false;
    this.menuPaused = false;
    this.pendingNextRealityIndex = null;
    this.finalSummary = aggregateSessionEvaluation({
      sessionId: this.manifest.id,
      sessionLabel: this.manifest.label,
      mode: this.manifest.mode,
      status: 'completed',
      totalRealities: this.manifest.realities.length,
      totalInvestigationSeconds: this.totalInvestigationSeconds,
      realityResults: this.lockedResults,
    });
    this.transitionTo('completed');
    this.callbacks.onSessionCompleted?.(this.finalSummary);
  }

  private transitionTo(nextState: SessionState): void {
    const prev = this.state;
    if (prev === nextState) return;
    if (
      [
        'reality_transition',
        'orientation',
        'completed',
        'abandoned',
        'ready',
      ].includes(nextState)
    ) {
      this.menuPaused = false;
      this.reportWriting = false;
    }
    this.state = nextState;
    this.callbacks.onStateChanged?.(prev, nextState);
  }
}
