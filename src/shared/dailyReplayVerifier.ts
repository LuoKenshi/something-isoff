import { DAILY_REALITY_DURATION_SECONDS } from './challenge.ts';
import {
  MAX_ACTION_EVENTS_PER_REALITY,
  type RealityActionEvent,
} from './dailyContract.ts';
import {
  DEFAULT_ANOMALY_REGISTRY,
  type AnomalyRegistry,
} from './game/anomalyDefinitions.ts';
import { AnomalyEngine } from './game/anomalyEngine.ts';
import type {
  AnomalyRuntimeSnapshot,
  ScenarioManifest,
} from './game/anomalyTypes.ts';
import { BEDROOM_ROOM } from './game/bedroomRoom.ts';
import { evaluateRealitySubmission } from './game/deduction.ts';
import {
  DEFAULT_MOVEMENT_CONFIG,
  type FacingDirection,
} from './game/movement.ts';
import {
  applyObjectAction,
  computeClockReading,
  DEFAULT_CLOCK_START_SECONDS,
  SessionObjectStateStore,
  type RuntimeObjectState,
} from './game/objectState.ts';
import type { RoomDefinition } from './game/roomTypes.ts';
import type {
  DraftDeduction,
  RealityEvaluationResult,
} from './game/sessionTypes.ts';

const MAX_SUBSTEP_SECONDS = 0.1;
const TELEPORT_SLACK_PIXELS = 42;

export type ReplayVerificationResult = {
  readonly verifiedSnapshots: readonly AnomalyRuntimeSnapshot[];
  readonly sanitizedEventCount: number;
  readonly clampedSteps: number;
  readonly effectiveElapsedSeconds: number;
};

function clampCoord(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, value));
}

function advanceEngineInSteps(
  engine: AnomalyEngine,
  totalDt: number,
  buildContext: (dt: number) => Parameters<AnomalyEngine['update']>[0],
  store: SessionObjectStateStore
): void {
  let remaining = Math.max(0, totalDt);
  while (remaining > 0.0001) {
    const dt = Math.min(MAX_SUBSTEP_SECONDS, remaining);
    engine.update(buildContext(dt));
    for (const revert of engine.consumePendingReverts()) {
      const prev = store.getState(revert.objectId);
      store.setState(revert.objectId, {
        ...prev,
        ...(revert.targetIsOn !== undefined ? { isOn: revert.targetIsOn } : {}),
        ...(revert.targetIsOpen !== undefined
          ? { isOpen: revert.targetIsOpen }
          : {}),
        ...(revert.targetPillowLifted !== undefined
          ? { pillowLifted: revert.targetPillowLifted }
          : {}),
      });
    }
    remaining -= dt;
  }
}

/**
 * Replays bounded chronological player movement, inspection, and interaction
 * events through the deterministic shared AnomalyEngine + ObjectStateStore.
 *
 * This guarantees the server never trusts client-claimed anomaly visibility,
 * discovery flags, or fabricated scores while reproducing legitimate room play.
 */
export function replayRealityActions(params: {
  readonly room?: RoomDefinition;
  readonly registry?: AnomalyRegistry;
  readonly scenario: ScenarioManifest;
  readonly normalClockAtBegin?: number;
  readonly initialObjects?: readonly [string, RuntimeObjectState][];
  readonly events: readonly RealityActionEvent[];
  readonly durationUsedSeconds: number;
  readonly maxDurationSeconds?: number;
}): ReplayVerificationResult {
  const room = params.room ?? BEDROOM_ROOM;
  const registry = params.registry ?? DEFAULT_ANOMALY_REGISTRY;
  const maxDuration =
    params.maxDurationSeconds ?? DAILY_REALITY_DURATION_SECONDS;
  const targetElapsed = Math.max(
    0,
    Math.min(maxDuration, params.durationUsedSeconds)
  );

  const store = new SessionObjectStateStore(room);
  if (params.initialObjects !== undefined) {
    for (const [objectId, state] of params.initialObjects) {
      if (room.objects.some((obj) => obj.id === objectId)) {
        store.setState(objectId, state);
      }
    }
  }

  const engine = new AnomalyEngine(room, registry);
  engine.loadScenario(params.scenario);
  engine.preserveNormalClock(
    params.normalClockAtBegin ?? DEFAULT_CLOCK_START_SECONDS
  );

  const boundedEvents = [...params.events]
    .slice(0, MAX_ACTION_EVENTS_PER_REALITY)
    .filter(
      (event) =>
        Number.isFinite(event.t) && event.t >= 0 && event.t <= maxDuration + 2
    )
    .sort((a, b) => a.t - b.t);

  let currentX = room.playerSpawn.x;
  let currentY = room.playerSpawn.y;
  let currentFacing: FacingDirection = 's';
  let currentMoving = false;
  let currentInspectId: string | null = null;
  let currentDeskNotebookOpen = false;
  let simTime = 0;
  let clampedSteps = 0;

  const buildContext = (dt: number) => {
    const lampState = store.getState('lamp');
    const wardrobeState = store.getState('wardrobe');
    const doorState = store.getState('door');
    const bedState = store.getState('bed');
    const tvState = store.getState('television');
    const windowState = store.getState('window');
    const deskState = store.getState('desk');
    return {
      dt,
      playerGround: { x: currentX, y: currentY },
      playerFacing: currentFacing,
      playerIsMoving: currentMoving,
      activeInspectionObjectId: currentInspectId,
      lampIsOn: lampState.isOn,
      wardrobeIsOpen: wardrobeState.isOpen,
      doorIsOpen: doorState.isOpen,
      pillowLifted: bedState.pillowLifted,
      tvIsOn: tvState.isOn,
      tvChannel: tvState.channel,
      windowCurtainsOpen: windowState.curtainsOpen,
      deskNotebookOpen:
        currentDeskNotebookOpen || deskState.deskFocus === 'notebook',
    };
  };

  for (const event of boundedEvents) {
    const eventTime = Math.min(event.t, maxDuration);
    if (eventTime > simTime) {
      advanceEngineInSteps(engine, eventTime - simTime, buildContext, store);
      simTime = eventTime;
    }

    if (event.kind === 'step') {
      const nextX = clampCoord(event.x, room.dimensions.worldWidth);
      const nextY = clampCoord(event.y, room.dimensions.worldHeight);
      const dtSinceLast = Math.max(0.05, eventTime - simTime + 0.05);
      const maxReach =
        DEFAULT_MOVEMENT_CONFIG.maxSpeed * Math.max(dtSinceLast, 0.25) +
        TELEPORT_SLACK_PIXELS;
      const dist = Math.hypot(nextX - currentX, nextY - currentY);
      if (dist > maxReach && simTime > 0) {
        const scale = maxReach / dist;
        currentX += (nextX - currentX) * scale;
        currentY += (nextY - currentY) * scale;
        clampedSteps += 1;
      } else {
        currentX = nextX;
        currentY = nextY;
      }
      currentFacing = event.facing;
      currentMoving = event.moving;
      currentInspectId = event.inspectId;
      currentDeskNotebookOpen = Boolean(event.deskNotebookOpen);
    } else if (event.kind === 'inspect') {
      if (room.objects.some((obj) => obj.id === event.objectId)) {
        if (event.x !== undefined && event.y !== undefined) {
          currentX = clampCoord(event.x, room.dimensions.worldWidth);
          currentY = clampCoord(event.y, room.dimensions.worldHeight);
        }
        currentInspectId = event.objectId;
        engine.notifyObjectInspected(event.objectId);
      }
    } else if (event.kind === 'action') {
      const clock = computeClockReading(engine.getEffectiveClockSeconds(), 0);
      const prevOverrides = engine.update(buildContext(0.01));
      const outcome = applyObjectAction(
        store,
        room,
        event.objectId,
        event.actionId,
        clock,
        {
          endlessPage: Boolean(prevOverrides.deskEndlessPageActive),
          tvHiddenChannelUnlocked: Boolean(
            prevOverrides.tvHiddenChannelUnlocked
          ),
        }
      );
      if (outcome !== null) {
        engine.notifyObjectAction(
          event.objectId,
          event.actionId,
          outcome.nextState.isOn,
          outcome.nextState.isOpen,
          'player'
        );
        currentDeskNotebookOpen = outcome.nextState.deskFocus === 'notebook';
      } else {
        // Keep engine state aligned for auxiliary UI actions even when state object stays default
        engine.notifyObjectAction(
          event.objectId,
          event.actionId,
          event.nextIsOn,
          event.nextIsOpen,
          'player'
        );
      }
    }
  }

  if (targetElapsed > simTime) {
    currentMoving = false;
    advanceEngineInSteps(engine, targetElapsed - simTime, buildContext, store);
    simTime = targetElapsed;
  }

  return {
    verifiedSnapshots: engine.getSnapshots(),
    sanitizedEventCount: boundedEvents.length,
    clampedSteps,
    effectiveElapsedSeconds: simTime,
  };
}

/**
 * Computes authoritative RealityEvaluationResult using server-replayed evidence
 * and shared natural-language validation, updating anomaly resolved status sequentially
 * for duplicates identically to live gameplay.
 */
export function evaluateVerifiedReality(params: {
  readonly realityIndex: number;
  readonly realityLabel: string;
  readonly scenario: ScenarioManifest;
  readonly durationUsedSeconds: number;
  readonly timedOut: boolean;
  readonly declaredStable: boolean;
  readonly drafts: readonly DraftDeduction[];
  readonly replay: ReplayVerificationResult;
  readonly registry?: AnomalyRegistry;
}): RealityEvaluationResult {
  const registry = params.registry ?? DEFAULT_ANOMALY_REGISTRY;
  return evaluateRealitySubmission({
    realityIndex: params.realityIndex,
    realityLabel: params.realityLabel,
    scenario: params.scenario,
    durationUsedSeconds: Math.min(
      DAILY_REALITY_DURATION_SECONDS,
      Math.max(0, params.durationUsedSeconds)
    ),
    timedOut: params.timedOut,
    declaredStable: params.declaredStable,
    drafts: params.drafts,
    anomalySnapshots: params.replay.verifiedSnapshots,
    registry,
  });
}
