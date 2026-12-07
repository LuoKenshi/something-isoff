import type {
  ClientSessionCheckpointPayload,
  DailyAttemptSessionState,
  DailyAttemptStateView,
  DailyCheckpointResponse,
  DailyCommunityStats,
  DailyMode,
  DailyPausedReason,
  DailyPersonalStats,
  DailyStatusResponse,
  DailySubmitRealityResponse,
  EngineCheckpointData,
  RealityActionEvent,
} from '../../shared/dailyContract.ts';
import type { FacingDirection } from '../core/movement.ts';
import {
  DEFAULT_CLOCK_START_SECONDS,
  type RuntimeObjectState,
} from '../core/objectState.ts';
import type { Point2D } from '../core/roomTypes.ts';
import type {
  DraftDeduction,
  SessionEvaluationSummary,
  SessionSnapshot,
  SessionState,
} from '../core/sessionTypes.ts';
import {
  abandonDailyAttempt,
  checkpointDailyAttempt,
  DailyApiError,
  fetchDailyStatus,
  pauseDailyAttempt,
  startDailyAttempt,
  submitDailyReality,
} from './daily.ts';

export type DailySyncReconcileHandler = {
  readonly onStatusUpdated?: (status: DailyStatusResponse) => void;
  readonly onNotice?: (message: string) => void;
  readonly onServerAttemptReconcile?: (attempt: DailyAttemptStateView) => void;
  readonly onServerSessionCompleted?: (params: {
    readonly summary: SessionEvaluationSummary;
    readonly mode: DailyMode | null;
    readonly rank: number | null;
    readonly totalParticipants: number;
    readonly personalStats: DailyPersonalStats | null;
    readonly communityStats: DailyCommunityStats | null;
  }) => void;
  readonly onServerAttemptExpired?: (message: string) => void;
};

export type DailyCheckpointSource = {
  readonly snapshot: SessionSnapshot;
  readonly ground: Point2D;
  readonly facing: FacingDirection;
  readonly objects: readonly [string, RuntimeObjectState][];
  readonly engine: EngineCheckpointData;
  readonly draftsByReality: readonly [number, readonly DraftDeduction[]][];
  readonly stableByReality: readonly [number, boolean][];
  readonly transitionRemainingSeconds: number;
  readonly paused: boolean;
  readonly pausedReason: DailyPausedReason;
};

function toSyncState(state: SessionState): DailyAttemptSessionState | null {
  if (
    state === 'orientation' ||
    state === 'investigating' ||
    state === 'finalizing_deductions'
  ) {
    return state;
  }
  if (state === 'reviewing_deductions') {
    return 'investigating';
  }
  return null;
}

/**
 * Coordinates authoritative server-backed Daily Mystery checkpoints, action traces,
 * pause/resume synchronization, conflict resolution, and reality submission.
 */
export class DailySessionSync {
  private readonly handlers: DailySyncReconcileHandler;
  private latestStatus: DailyStatusResponse | null = null;
  private activeAttempt: DailyAttemptStateView | null = null;
  private offlineFallback = false;
  private pendingEvents: RealityActionEvent[] = [];
  private normalClockAtBegin = DEFAULT_CLOCK_START_SECONDS;
  private lastStepWallMs = 0;
  private lastStepPos: Point2D | null = null;
  private lastInspectId: string | null = null;
  private lastMoving = false;
  private lastCheckpointWallMs = 0;
  private inFlight: Promise<void> = Promise.resolve();
  private queuedFlush = false;
  private retryTimer: number | null = null;

  constructor(handlers: DailySyncReconcileHandler = {}) {
    this.handlers = handlers;
  }

  getStatus(): DailyStatusResponse | null {
    return this.latestStatus;
  }

  getActiveAttempt(): DailyAttemptStateView | null {
    return this.activeAttempt;
  }

  isServerDailyActive(): boolean {
    return this.activeAttempt !== null && !this.offlineFallback;
  }

  isOfflineFallback(): boolean {
    return this.offlineFallback;
  }

  clearActiveSession(): void {
    this.activeAttempt = null;
    this.offlineFallback = false;
    this.pendingEvents = [];
    this.lastStepWallMs = 0;
    this.lastStepPos = null;
    this.lastInspectId = null;
    this.lastMoving = false;
    this.queuedFlush = false;
    if (this.retryTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  async refreshStatus(): Promise<DailyStatusResponse | null> {
    try {
      const status = await fetchDailyStatus();
      this.latestStatus = status;
      this.handlers.onStatusUpdated?.(status);
      return status;
    } catch (error) {
      if (error instanceof DailyApiError && error.unreachable) {
        return null;
      }
      return this.latestStatus;
    }
  }

  async openOrStartDaily(
    requestedMode?: DailyMode
  ): Promise<
    | { readonly kind: 'server'; readonly attempt: DailyAttemptStateView }
    | { readonly kind: 'completed'; readonly status: DailyStatusResponse }
    | { readonly kind: 'blocked'; readonly message: string }
    | { readonly kind: 'offline' }
  > {
    this.clearActiveSession();
    let status: DailyStatusResponse;
    try {
      status = await fetchDailyStatus();
      this.latestStatus = status;
      this.handlers.onStatusUpdated?.(status);
    } catch (error) {
      if (error instanceof DailyApiError && error.unreachable) {
        this.offlineFallback = true;
        return { kind: 'offline' };
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to contact Daily Mystery server.';
      this.handlers.onNotice?.(message);
      return { kind: 'blocked', message };
    }

    if (!status.isAuthenticated) {
      const msg = 'Sign in to Reddit to play today’s Daily Mystery.';
      this.handlers.onNotice?.(msg);
      return { kind: 'blocked', message: msg };
    }

    if (status.activeAttempt !== null) {
      this.activeAttempt = status.activeAttempt;
      this.normalClockAtBegin = status.activeAttempt.normalClockAtBegin;
      return { kind: 'server', attempt: status.activeAttempt };
    }

    if (status.isPostExpired) {
      if (status.completedSummary !== null) {
        return { kind: 'completed', status };
      }
      const msg =
        status.nextMysteryMessage ??
        'This Daily Mystery post has ended. Open today’s post to play.';
      this.handlers.onNotice?.(msg);
      return { kind: 'blocked', message: msg };
    }

    if (
      !status.canPlayOfficial &&
      !status.canPlayDevReplay &&
      status.completedSummary !== null
    ) {
      return { kind: 'completed', status };
    }

    if (!status.canPlayOfficial && !status.canPlayDevReplay) {
      const msg = status.nextMysteryMessage ?? 'Next mystery arrives tomorrow.';
      this.handlers.onNotice?.(msg);
      return { kind: 'blocked', message: msg };
    }

    const modeToStart =
      requestedMode ??
      (!status.canPlayOfficial && status.canPlayDevReplay
        ? 'dev-replay'
        : undefined);

    try {
      const started = await startDailyAttempt(modeToStart);
      this.activeAttempt = started.attempt;
      this.normalClockAtBegin = started.attempt.normalClockAtBegin;
      return { kind: 'server', attempt: started.attempt };
    } catch (error) {
      if (error instanceof DailyApiError) {
        if (error.unreachable) {
          this.offlineFallback = true;
          return { kind: 'offline' };
        }
        this.handlers.onNotice?.(error.message);
        return { kind: 'blocked', message: error.message };
      }
      return {
        kind: 'blocked',
        message: 'Failed to start Daily Mystery.',
      };
    }
  }

  noteBeginInvestigation(normalClockSeconds: number): void {
    this.normalClockAtBegin = normalClockSeconds;
    this.pendingEvents = [];
  }

  recordStep(params: {
    readonly wallNowMs: number;
    readonly realityElapsedSeconds: number;
    readonly ground: Point2D;
    readonly facing: FacingDirection;
    readonly moving: boolean;
    readonly inspectId: string | null;
    readonly deskNotebookOpen: boolean;
  }): void {
    if (!this.isServerDailyActive()) return;
    const dist =
      this.lastStepPos === null
        ? 999
        : Math.hypot(
            params.ground.x - this.lastStepPos.x,
            params.ground.y - this.lastStepPos.y
          );
    const stateChanged =
      params.moving !== this.lastMoving ||
      params.inspectId !== this.lastInspectId ||
      dist >= 36;
    if (!stateChanged && params.wallNowMs - this.lastStepWallMs < 240) {
      return;
    }

    this.lastStepWallMs = params.wallNowMs;
    this.lastStepPos = params.ground;
    this.lastMoving = params.moving;
    this.lastInspectId = params.inspectId;

    this.pendingEvents.push({
      kind: 'step',
      t: params.realityElapsedSeconds,
      x: Math.round(params.ground.x * 10) / 10,
      y: Math.round(params.ground.y * 10) / 10,
      facing: params.facing,
      moving: params.moving,
      inspectId: params.inspectId,
      ...(params.deskNotebookOpen ? { deskNotebookOpen: true } : {}),
    });
  }

  recordInspect(
    objectId: string,
    realityElapsedSeconds: number,
    ground: Point2D
  ): void {
    if (!this.isServerDailyActive()) return;
    this.pendingEvents.push({
      kind: 'inspect',
      t: realityElapsedSeconds,
      objectId,
      x: Math.round(ground.x * 10) / 10,
      y: Math.round(ground.y * 10) / 10,
    });
  }

  recordObjectAction(
    objectId: string,
    actionId: string,
    nextIsOn: boolean,
    nextIsOpen: boolean,
    realityElapsedSeconds: number
  ): void {
    if (!this.isServerDailyActive()) return;
    this.pendingEvents.push({
      kind: 'action',
      t: realityElapsedSeconds,
      objectId,
      actionId,
      nextIsOn,
      nextIsOpen,
    });
  }

  shouldPeriodicFlush(wallNowMs: number): boolean {
    if (!this.isServerDailyActive()) return false;
    return wallNowMs - this.lastCheckpointWallMs >= 2500;
  }

  flushCheckpoint(
    source: DailyCheckpointSource,
    options: { readonly force?: boolean; readonly keepalive?: boolean } = {}
  ): Promise<void> {
    if (!this.isServerDailyActive()) return Promise.resolve();
    const syncState = toSyncState(source.snapshot.state);
    if (syncState === null) return Promise.resolve();

    const nowWall =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!options.force && nowWall - this.lastCheckpointWallMs < 2200) {
      return Promise.resolve();
    }

    this.queuedFlush = true;
    const run = async () => {
      if (!this.queuedFlush || !this.activeAttempt) return;
      this.queuedFlush = false;

      const attempt = this.activeAttempt;
      const sendEvents = this.pendingEvents.slice(0, 240);
      const payload: ClientSessionCheckpointPayload = {
        attemptId: attempt.attemptId,
        revision: attempt.revision,
        state: syncState,
        currentRealityIndex: source.snapshot.currentRealityIndex,
        realityElapsedSeconds: source.snapshot.realityElapsedSeconds,
        realityRemainingSeconds: source.snapshot.realityRemainingSeconds,
        finalizingRemainingSeconds: source.snapshot.finalizingRemainingSeconds,
        transitionRemainingSeconds: source.transitionRemainingSeconds,
        totalInvestigationSeconds: source.snapshot.totalInvestigationSeconds,
        paused: source.paused,
        pausedReason: source.pausedReason,
        ground: source.ground,
        facing: source.facing,
        objects: source.objects,
        draftsByReality: source.draftsByReality,
        stableByReality: source.stableByReality,
        engine: source.engine,
        deltaEvents: sendEvents,
        eventCursor: attempt.eventCursor,
        normalClockAtBegin: this.normalClockAtBegin,
      };

      try {
        const resp = await checkpointDailyAttempt(
          payload,
          Boolean(options.keepalive)
        );
        this.lastCheckpointWallMs =
          typeof performance !== 'undefined' ? performance.now() : Date.now();
        this.pendingEvents = this.pendingEvents.slice(sendEvents.length);
        this.handleServerCheckpointResponse(resp, payload.currentRealityIndex);
      } catch (error) {
        this.handleMutationError(error, () => {
          void this.flushCheckpoint(source, { force: true });
        });
      }
    };

    this.inFlight = this.inFlight.then(run, run);
    return this.inFlight;
  }

  syncPause(paused: boolean, pausedReason: DailyPausedReason): Promise<void> {
    if (!this.isServerDailyActive()) return Promise.resolve();
    const run = async () => {
      const attempt = this.activeAttempt;
      if (!attempt) return;
      try {
        const resp = await pauseDailyAttempt({
          attemptId: attempt.attemptId,
          revision: attempt.revision,
          paused,
          pausedReason,
        });
        this.handleServerCheckpointResponse(resp, attempt.currentRealityIndex);
      } catch (error) {
        this.handleMutationError(error);
      }
    };
    this.inFlight = this.inFlight.then(run, run);
    return this.inFlight;
  }

  async submitReality(params: {
    readonly realityIndex: number;
    readonly timedOut: boolean;
    readonly realityElapsedSeconds: number;
    readonly declaredStable: boolean;
    readonly drafts: readonly DraftDeduction[];
    readonly objects: readonly [string, RuntimeObjectState][];
  }): Promise<DailySubmitRealityResponse | null> {
    if (!this.isServerDailyActive()) return null;
    await this.inFlight;
    const attempt = this.activeAttempt;
    if (!attempt) return null;

    const sendEvents = [...this.pendingEvents];
    const response = await submitDailyReality({
      attemptId: attempt.attemptId,
      revision: attempt.revision,
      realityIndex: params.realityIndex,
      timedOut: params.timedOut,
      realityElapsedSeconds: params.realityElapsedSeconds,
      declaredStable: params.declaredStable,
      drafts: params.drafts,
      deltaEvents: sendEvents,
      objects: params.objects,
      normalClockAtBegin: this.normalClockAtBegin,
    });

    this.pendingEvents = [];
    this.lastStepPos = null;
    this.lastStepWallMs = 0;

    if (response.completed) {
      this.activeAttempt = null;
      void this.refreshStatus();
    } else if (response.attempt !== null) {
      this.activeAttempt = response.attempt;
      this.normalClockAtBegin = response.attempt.normalClockAtBegin;
    }

    return response;
  }

  async abandon(): Promise<void> {
    if (!this.activeAttempt) return;
    const id = this.activeAttempt.attemptId;
    this.clearActiveSession();
    try {
      await abandonDailyAttempt(id);
      void this.refreshStatus();
    } catch {
      // Non-fatal if already closed/expired server-side
    }
  }

  private handleServerCheckpointResponse(
    resp: DailyCheckpointResponse,
    _previousRealityIndex: number
  ): void {
    const updated = resp.attempt;
    if (updated.status === 'expired') {
      this.clearActiveSession();
      this.handlers.onServerAttemptExpired?.(
        'UTC midnight passed and this Daily Mystery expired.'
      );
      void this.refreshStatus();
      return;
    }

    if (updated.status === 'completed' && resp.completedSummary !== undefined) {
      const mode = updated.mode;
      this.clearActiveSession();
      this.handlers.onServerSessionCompleted?.({
        summary: resp.completedSummary,
        mode,
        rank: resp.completedRank ?? null,
        totalParticipants: resp.completedTotalParticipants ?? 0,
        personalStats: resp.personalStats ?? null,
        communityStats: resp.communityStats ?? null,
      });
      void this.refreshStatus();
      return;
    }

    const prevServerReality =
      this.activeAttempt?.currentRealityIndex ?? updated.currentRealityIndex;
    const prevRevision = this.activeAttempt?.revision ?? updated.revision;
    this.activeAttempt = updated;

    // Reconcile only when the server itself advanced past our last known server reality
    if (
      updated.currentRealityIndex > prevServerReality ||
      resp.autoLockedReality !== undefined ||
      updated.revision > prevRevision + 1
    ) {
      this.pendingEvents = [];
      this.handlers.onServerAttemptReconcile?.(updated);
    }
  }

  private handleMutationError(error: unknown, onRetry?: () => void): void {
    if (!(error instanceof DailyApiError)) return;
    if (error.status === 409 && error.latestAttempt !== undefined) {
      this.activeAttempt = error.latestAttempt;
      this.pendingEvents = [];
      this.handlers.onNotice?.(error.message);
      this.handlers.onServerAttemptReconcile?.(error.latestAttempt);
      return;
    }
    if (error.status === 410) {
      this.clearActiveSession();
      this.handlers.onServerAttemptExpired?.(error.message);
      void this.refreshStatus();
      return;
    }
    if (error.unreachable && onRetry && typeof window !== 'undefined') {
      if (this.retryTimer === null) {
        this.retryTimer = window.setTimeout(() => {
          this.retryTimer = null;
          onRetry();
        }, 2000);
      }
    }
  }
}
