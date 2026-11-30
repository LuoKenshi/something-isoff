import {
  AnomalyRegistry,
  CHAIR_WANDER_SPOTS,
  DEFAULT_ANOMALY_REGISTRY,
  DESK_REWRITING_PHRASES,
  FICTIONAL_NOTEBOOK_TEXT,
  FICTIONAL_PREDICTION_TEXT,
  FICTIONAL_REPEATING_ENTRY,
  IMPOSSIBLE_LOG_DATES,
  PILLOW_NOTE_SEQUENCE,
} from './anomalyDefinitions.ts';
import type {
  ActivationCondition,
  AnomalyDefinition,
  AnomalyLifecycleState,
  AnomalyRuntimeSnapshot,
  AnomalyVisualOverrides,
  DoorInteriorMode,
  ScenarioManifest,
  SeededAnomalyParams,
  TvFrozenRoomSnapshot,
  TvOverrideFeedMode,
  WardrobeInteriorMode,
  WindowVisualMode,
} from './anomalyTypes.ts';
import type { FacingDirection } from './movement.ts';
import { DEFAULT_CLOCK_START_SECONDS } from './objectState.ts';
import {
  BEDROOM_MIRROR_CONFIG,
  computeMirrorReflectionState,
  type MirrorAppearanceVariant,
} from './reflection.ts';
import type { Point2D, Rect, RoomDefinition } from './roomTypes.ts';
import { footprintToWorldRect, rectsOverlap } from './roomValidation.ts';
import { SCENARIO_NORMAL } from './scenarios.ts';

export type PendingStateRevert = {
  readonly objectId: string;
  readonly targetIsOn?: boolean;
  readonly targetIsOpen?: boolean;
  readonly targetPillowLifted?: boolean;
};

export type PendingFictionalLogAction = {
  readonly mode: 'add' | 'update';
  readonly anomalyId: string;
  readonly objectLabel: string;
  readonly text: string;
  readonly clockFormattedOverride?: string;
};

type ReflectionHistorySample = {
  time: number;
  worldX: number;
  worldY: number;
  facing: FacingDirection;
  isMoving: boolean;
  scale: number;
};

const MAX_REFLECTION_HISTORY = 90;

type InstanceRuntime = {
  readonly def: AnomalyDefinition;
  readonly activation: ActivationCondition;
  readonly seededParams?: SeededAnomalyParams;
  lifecycle: AnomalyLifecycleState;
  elapsedActiveSeconds: number;
  interactionCount: number;
  dwellSeconds: number;
  lookAwaySeconds: number;
  cooldownSeconds: number;
  inObservationZone: boolean;
  lingerSeconds: number;
  wardrobeDepth: number;
  pillowCycleCount: number;
  deskArrangement: 0 | 1 | 2;
  chairSpotIndex: number;
  tvChannelCyclingCount: number;
  tvHasBeenTurnedOn: boolean;
  tvToggledOffAfterOn: boolean;
  tvMovedAfterFreeze: boolean;
  fictionalNoteEmitted: boolean;
  clockJumpCount: number;
  watchedFreezeSeconds: number;
  watchedWasPaused: boolean;
  lampTurnedOffObserved: boolean;
  lampMovedPoolDistance: number;
  wardrobeOpenCount: number;
  wardrobeContentVariant: 0 | 1 | 2;
  moonFollowedDistance: number;
  lastObservedPlayerX: number | null;
  lastObservedPlayerY: number | null;
  pillowReturnAtElapsed: number | null;
  deskPageTurnCount: number;
  deskRewriteIndex: number;
  deskMugCount: number;
  fictionalDateIndex: number;
  fictionalRepeatCount: number;
  chairApproachToggled: boolean;
  pendingRevert: {
    readonly objectId: string;
    readonly executeAtElapsed: number;
    readonly revertToIsOn?: boolean;
    readonly revertToIsOpen?: boolean;
  } | null;
  timeInfectionLastTarget: string | null;
  timeInfectionHasReverted: boolean;
  reflectionPhase: number;
  debugDetail: string;
};

export type AnomalyTickContext = {
  readonly dt: number;
  readonly playerGround: Point2D;
  readonly playerFacing: FacingDirection;
  readonly playerIsMoving: boolean;
  readonly activeInspectionObjectId: string | null;
  readonly lampIsOn: boolean;
  readonly wardrobeIsOpen: boolean;
  readonly doorIsOpen: boolean;
  readonly pillowLifted: boolean;
  readonly tvIsOn: boolean;
  readonly tvChannel: string;
  readonly windowCurtainsOpen?: boolean;
};

/**
 * Pure-TypeScript deterministic anomaly runtime engine.
 * Tracks investigation-relative time, activation/reveal conditions,
 * compound history, and non-destructive visual/behavioral overrides.
 */
export class AnomalyEngine {
  private readonly room: RoomDefinition;
  private readonly registry: AnomalyRegistry;
  private scenario: ScenarioManifest = SCENARIO_NORMAL;
  private instances = new Map<string, InstanceRuntime>();

  private elapsedSeconds = 0;
  private effectiveClockSeconds = DEFAULT_CLOCK_START_SECONDS;
  private readyReverts: PendingStateRevert[] = [];
  private pendingFictionalNote: string | null = null;
  private pendingFictionalLogActions: PendingFictionalLogAction[] = [];
  private pendingChairRelocation: Point2D | null = null;

  // Pre-allocated ring buffer for A13 delayed mirror reflection (zero per-frame allocations)
  private readonly reflectionHistory: ReflectionHistorySample[] = Array.from(
    { length: MAX_REFLECTION_HISTORY },
    () => ({
      time: 0,
      worldX: BEDROOM_MIRROR_CONFIG.mirrorCenterX,
      worldY: BEDROOM_MIRROR_CONFIG.mirrorBaselineY,
      facing: 's' as FacingDirection,
      isMoving: false,
      scale: 0.8,
    })
  );
  private reflectionHistoryHead = 0;
  private reflectionHistoryCount = 0;
  private lastReflectionSampleTime = -1;
  private frozenTvSnapshot: TvFrozenRoomSnapshot | null = null;
  private initialLampStateSnapshot = true;
  private initialWardrobeStateSnapshot = false;

  constructor(
    room: RoomDefinition,
    registry: AnomalyRegistry = DEFAULT_ANOMALY_REGISTRY
  ) {
    this.room = room;
    this.registry = registry;
    this.loadScenario(SCENARIO_NORMAL);
  }

  loadScenario(manifest: ScenarioManifest): void {
    this.scenario = manifest;
    this.reset();
  }

  getScenario(): ScenarioManifest {
    return this.scenario;
  }

  reset(): void {
    this.instances.clear();
    this.elapsedSeconds = 0;
    this.effectiveClockSeconds = DEFAULT_CLOCK_START_SECONDS;
    this.readyReverts = [];
    this.pendingFictionalNote = null;
    this.pendingFictionalLogActions = [];
    this.pendingChairRelocation = null;
    this.reflectionHistoryHead = 0;
    this.reflectionHistoryCount = 0;
    this.lastReflectionSampleTime = -1;
    this.frozenTvSnapshot = null;
    this.initialLampStateSnapshot = true;
    this.initialWardrobeStateSnapshot = false;

    for (const entry of this.scenario.anomalies) {
      const def = this.registry.get(entry.anomalyId);
      if (def === undefined) continue;

      const activation = entry.activationOverride ?? def.activation;
      const startsActive = activation.type === 'immediate';
      this.instances.set(def.id, {
        def,
        activation,
        ...(entry.seededParams !== undefined
          ? { seededParams: entry.seededParams }
          : {}),
        lifecycle: startsActive ? 'active' : 'configured',
        elapsedActiveSeconds: 0,
        interactionCount: 0,
        dwellSeconds: 0,
        lookAwaySeconds: 0,
        cooldownSeconds: 0,
        inObservationZone: false,
        lingerSeconds: 0,
        wardrobeDepth: 0,
        pillowCycleCount: 0,
        deskArrangement: entry.seededParams?.initialArrangement ?? 0,
        chairSpotIndex: 0,
        tvChannelCyclingCount: 0,
        tvHasBeenTurnedOn: false,
        tvToggledOffAfterOn: false,
        tvMovedAfterFreeze: false,
        fictionalNoteEmitted: false,
        clockJumpCount: 0,
        watchedFreezeSeconds: 0,
        watchedWasPaused: false,
        lampTurnedOffObserved: false,
        lampMovedPoolDistance: 0,
        wardrobeOpenCount: 0,
        wardrobeContentVariant: 0,
        moonFollowedDistance: 0,
        lastObservedPlayerX: null,
        lastObservedPlayerY: null,
        pillowReturnAtElapsed: null,
        deskPageTurnCount: 0,
        deskRewriteIndex: 0,
        deskMugCount: 1,
        fictionalDateIndex: 0,
        fictionalRepeatCount: 0,
        chairApproachToggled: false,
        pendingRevert: null,
        timeInfectionLastTarget: null,
        timeInfectionHasReverted: false,
        reflectionPhase: 0,
        debugDetail: startsActive ? 'active (immediate)' : 'waiting trigger',
      });
    }
  }

  preserveNormalClock(seconds: number): void {
    if (Number.isFinite(seconds)) this.effectiveClockSeconds = seconds;
  }

  getEffectiveClockSeconds(): number {
    return this.effectiveClockSeconds;
  }

  getElapsedSeconds(): number {
    return this.elapsedSeconds;
  }

  getSnapshots(): readonly AnomalyRuntimeSnapshot[] {
    return [...this.instances.values()].map((inst) => ({
      id: inst.def.id,
      internalName: inst.def.internalName,
      lifecycle: inst.lifecycle,
      targetObjectIds: inst.def.targetObjectIds,
      primaryObjectId: inst.def.primaryObjectId,
      elapsedActiveSeconds: inst.elapsedActiveSeconds,
      interactionCount: inst.interactionCount,
      symptomVisible:
        inst.lifecycle === 'observable' || inst.lifecycle === 'resolved',
      debugDetail: inst.debugDetail,
    }));
  }

  getInstance(anomalyId: string): AnomalyRuntimeSnapshot | undefined {
    const inst = this.instances.get(anomalyId);
    if (inst === undefined) return undefined;
    return {
      id: inst.def.id,
      internalName: inst.def.internalName,
      lifecycle: inst.lifecycle,
      targetObjectIds: inst.def.targetObjectIds,
      primaryObjectId: inst.def.primaryObjectId,
      elapsedActiveSeconds: inst.elapsedActiveSeconds,
      interactionCount: inst.interactionCount,
      symptomVisible:
        inst.lifecycle === 'observable' || inst.lifecycle === 'resolved',
      debugDetail: inst.debugDetail,
    };
  }

  markResolved(anomalyId: string): void {
    const inst = this.instances.get(anomalyId);
    if (inst !== undefined) {
      inst.lifecycle = 'resolved';
    }
  }

  consumePendingReverts(): readonly PendingStateRevert[] {
    if (this.readyReverts.length === 0) return [];
    const copy = [...this.readyReverts];
    this.readyReverts = [];
    return copy;
  }

  consumePendingFictionalNote(): string | null {
    const note = this.pendingFictionalNote;
    this.pendingFictionalNote = null;
    return note;
  }

  consumePendingFictionalLogActions(): readonly PendingFictionalLogAction[] {
    if (this.pendingFictionalLogActions.length === 0) return [];
    const copy = [...this.pendingFictionalLogActions];
    this.pendingFictionalLogActions = [];
    return copy;
  }

  consumePendingChairRelocation(): Point2D | null {
    const pos = this.pendingChairRelocation;
    this.pendingChairRelocation = null;
    return pos;
  }

  notifyObjectInspected(objectId: string): void {
    for (const inst of this.instances.values()) {
      if (inst.lifecycle === 'deactivated') continue;

      if (
        (inst.def.id === 'A01' ||
          inst.def.id === 'A14' ||
          inst.def.id === 'A15' ||
          inst.def.id === 'A16') &&
        objectId === 'mirror'
      ) {
        inst.interactionCount += 1;
        if (inst.lifecycle === 'configured') {
          inst.lifecycle = 'active';
        }
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }

      if (inst.def.id === 'A13' && objectId === 'mirror') {
        inst.interactionCount += 1;
      }

      if (
        (inst.def.id === 'A07' ||
          inst.def.id === 'A32' ||
          inst.def.id === 'A33' ||
          inst.def.id === 'A34') &&
        objectId === 'window'
      ) {
        inst.interactionCount += 1;
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }

      if (
        (inst.def.id === 'A24' || inst.def.id === 'A25') &&
        objectId === 'lamp'
      ) {
        inst.interactionCount += 1;
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }

      if (
        (inst.def.id === 'A02' || inst.def.id === 'A21') &&
        objectId === 'clock'
      ) {
        inst.interactionCount += 1;
        if (inst.lifecycle === 'active') {
          inst.lifecycle = 'observable';
        }
      }

      if (inst.def.id === 'A08' && objectId === 'bed') {
        if (inst.pillowCycleCount >= 1) {
          inst.lifecycle = this.promoteToObservable(inst.lifecycle);
        }
      }

      if (
        (inst.def.id === 'A36' ||
          inst.def.id === 'A37' ||
          inst.def.id === 'A38') &&
        objectId === 'bed'
      ) {
        inst.interactionCount += 1;
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }

      if (
        (inst.def.id === 'A40' ||
          inst.def.id === 'A41' ||
          inst.def.id === 'A42') &&
        objectId === 'desk'
      ) {
        inst.interactionCount += 1;
        if (
          inst.def.id === 'A40' ||
          inst.def.id === 'A41' ||
          inst.deskMugCount > 1
        ) {
          inst.lifecycle = this.promoteToObservable(inst.lifecycle);
        }
      }

      if (
        (inst.def.id === 'A43' ||
          inst.def.id === 'A44' ||
          inst.def.id === 'A45') &&
        objectId === 'chair'
      ) {
        inst.interactionCount += 1;
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }

      if (
        (inst.def.id === 'A46' ||
          inst.def.id === 'A47' ||
          inst.def.id === 'A48') &&
        objectId === 'notebook' &&
        inst.fictionalNoteEmitted
      ) {
        inst.interactionCount += 1;
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }
    }
  }

  notifyObjectAction(
    objectId: string,
    actionId: string,
    nextIsOn: boolean,
    nextIsOpen: boolean,
    origin: 'player' | 'anomaly' = 'player'
  ): void {
    // Guard against recursive loops caused by anomaly-originated state reverts
    if (origin === 'anomaly') {
      return;
    }

    for (const inst of this.instances.values()) {
      if (inst.lifecycle === 'deactivated') continue;

      switch (inst.def.id) {
        case 'A03': {
          if (objectId === 'television' && actionId === 'next_channel') {
            inst.tvChannelCyclingCount += 1;
            inst.interactionCount = inst.tvChannelCyclingCount;
            if (inst.tvChannelCyclingCount >= 3) {
              if (inst.lifecycle === 'configured') {
                inst.lifecycle = 'active';
              }
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = 'Channel 0 unlocked';
            } else {
              inst.debugDetail = `channels cycled: ${inst.tvChannelCyclingCount}/3`;
            }
          }
          break;
        }
        case 'A05': {
          if (objectId === 'wardrobe' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (nextIsOpen) {
              inst.wardrobeDepth = Math.min(3, inst.wardrobeDepth + 1);
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = `nested depth: ${inst.wardrobeDepth}`;
            }
          }
          break;
        }
        case 'A06': {
          if (objectId === 'door' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (nextIsOpen) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = 'doorway loops to room';
            }
          }
          break;
        }
        case 'A08': {
          if (objectId === 'bed' && actionId === 'primary') {
            inst.pillowCycleCount += 1;
            inst.interactionCount = inst.pillowCycleCount;
            if (inst.pillowCycleCount >= 2) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            } else if (inst.lifecycle === 'configured') {
              inst.lifecycle = 'active';
            }
            const noteIdx =
              (inst.pillowCycleCount - 1) % PILLOW_NOTE_SEQUENCE.length;
            inst.debugDetail = `note #${noteIdx + 1}: "${PILLOW_NOTE_SEQUENCE[noteIdx] ?? ''}"`;
          }
          break;
        }
        case 'A12': {
          if (
            (inst.lifecycle === 'active' ||
              inst.lifecycle === 'observable' ||
              inst.lifecycle === 'resolved') &&
            (objectId === 'lamp' || objectId === 'wardrobe') &&
            actionId === 'primary'
          ) {
            inst.interactionCount += 1;
            inst.timeInfectionLastTarget = objectId;
            inst.pendingRevert = {
              objectId,
              executeAtElapsed: this.elapsedSeconds + 3.0,
              ...(objectId === 'lamp' ? { revertToIsOn: !nextIsOn } : {}),
              ...(objectId === 'wardrobe'
                ? { revertToIsOpen: !nextIsOpen }
                : {}),
            };
            inst.debugDetail = `queued revert on ${objectId} (+3.0s)`;
          }
          break;
        }
        case 'A17':
        case 'A18': {
          if (
            objectId === 'television' &&
            (actionId === 'primary' || actionId === 'power_toggle')
          ) {
            inst.interactionCount += 1;
            if (nextIsOn) {
              inst.tvHasBeenTurnedOn = true;
            }
          }
          break;
        }
        case 'A19': {
          if (
            objectId === 'television' &&
            (actionId === 'primary' || actionId === 'power_toggle')
          ) {
            inst.interactionCount += 1;
            if (nextIsOn) {
              inst.tvHasBeenTurnedOn = true;
            } else if (inst.tvHasBeenTurnedOn) {
              inst.tvToggledOffAfterOn = true;
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = 'still broadcasting after power off';
            }
          }
          break;
        }
        case 'A23': {
          if (objectId === 'lamp' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (!nextIsOn) {
              inst.lampTurnedOffObserved = true;
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = 'lamp stayed lit without power';
            }
          }
          break;
        }
        case 'A24':
        case 'A25': {
          if (objectId === 'lamp' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (nextIsOn) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
          }
          break;
        }
        case 'A26':
        case 'A28': {
          if (objectId === 'wardrobe' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (nextIsOpen) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail =
                inst.def.id === 'A26'
                  ? 'flooded cabinet revealed'
                  : 'floating clothes revealed';
            }
          }
          break;
        }
        case 'A27': {
          if (objectId === 'wardrobe' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (nextIsOpen) {
              inst.wardrobeOpenCount += 1;
              const mod = (inst.wardrobeOpenCount - 1) % 3;
              inst.wardrobeContentVariant = mod === 1 ? 1 : mod === 2 ? 2 : 0;
              if (inst.wardrobeOpenCount >= 2) {
                inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              } else if (inst.lifecycle === 'configured') {
                inst.lifecycle = 'active';
              }
              inst.debugDetail = `wardrobe variant #${inst.wardrobeContentVariant} (opens: ${inst.wardrobeOpenCount})`;
            }
          }
          break;
        }
        case 'A29':
        case 'A30':
        case 'A31': {
          if (objectId === 'door' && actionId === 'primary') {
            inst.interactionCount += 1;
            if (nextIsOpen) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail =
                inst.def.id === 'A29'
                  ? 'door opened onto other world'
                  : inst.def.id === 'A30'
                    ? 'door opened onto altered bedroom'
                    : 'door blocked by brick wall';
            }
          }
          break;
        }
        case 'A35': {
          if (objectId === 'bed' && actionId === 'primary') {
            inst.interactionCount += 1;
            // Player lifted the pillow -> queue pillow returning itself moments later
            inst.pillowCycleCount += 1;
            inst.pillowReturnAtElapsed = this.elapsedSeconds + 1.6;
            if (inst.lifecycle === 'configured') {
              inst.lifecycle = 'active';
            }
            inst.debugDetail = 'pillow lifted; return queued';
          }
          break;
        }
        case 'A39': {
          if (objectId === 'desk' && actionId === 'turn_page') {
            inst.interactionCount += 1;
            inst.deskPageTurnCount += 1;
            if (inst.deskPageTurnCount >= 2) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            } else if (inst.lifecycle === 'configured') {
              inst.lifecycle = 'active';
            }
            inst.debugDetail = `same page repeated (${inst.deskPageTurnCount} turns)`;
          }
          break;
        }
        case 'A40': {
          if (
            objectId === 'desk' &&
            (actionId === 'inspect_notebook' ||
              actionId === 'turn_page' ||
              actionId === 'primary')
          ) {
            inst.interactionCount += 1;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        }
        case 'A41': {
          if (
            objectId === 'desk' &&
            (actionId === 'inspect_mug' || actionId === 'primary')
          ) {
            inst.interactionCount += 1;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        }
        case 'A42': {
          if (objectId === 'desk') {
            inst.interactionCount += 1;
            if (inst.deskMugCount < 4) {
              inst.deskMugCount += 1;
            }
            if (inst.deskMugCount >= 2) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = `desk mugs: ${inst.deskMugCount}`;
          }
          break;
        }
        case 'A48': {
          if (
            (objectId === 'lamp' || objectId === 'mirror') &&
            inst.fictionalNoteEmitted
          ) {
            inst.interactionCount += 1;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            inst.debugDetail = 'prediction matched player action';
          }
          break;
        }
        default:
          break;
      }
    }
  }

  update(ctx: AnomalyTickContext): AnomalyVisualOverrides {
    const dt = Math.max(0, Math.min(ctx.dt, 0.1));
    this.elapsedSeconds += dt;

    if (this.frozenTvSnapshot === null) {
      this.frozenTvSnapshot = {
        playerX: ctx.playerGround.x,
        playerY: ctx.playerGround.y,
        lampOn: ctx.lampIsOn,
        wardrobeOpen: ctx.wardrobeIsOpen,
      };
      this.initialLampStateSnapshot = ctx.lampIsOn;
      this.initialWardrobeStateSnapshot = ctx.wardrobeIsOpen;
    }

    // Record bounded 10Hz reflection history for A13 zero-allocation delayed playback
    if (
      this.lastReflectionSampleTime < 0 ||
      this.elapsedSeconds - this.lastReflectionSampleTime >= 0.08
    ) {
      this.lastReflectionSampleTime = this.elapsedSeconds;
      const baseRef = computeMirrorReflectionState(
        ctx.playerGround,
        ctx.playerFacing,
        ctx.playerIsMoving,
        BEDROOM_MIRROR_CONFIG
      );
      const slot = this.reflectionHistory[this.reflectionHistoryHead];
      if (slot !== undefined) {
        slot.time = this.elapsedSeconds;
        slot.worldX = baseRef.worldX;
        slot.worldY = baseRef.worldY;
        slot.facing = baseRef.facing;
        slot.isMoving = ctx.playerIsMoving;
        slot.scale = baseRef.scale;
      }
      this.reflectionHistoryHead =
        (this.reflectionHistoryHead + 1) % MAX_REFLECTION_HISTORY;
      if (this.reflectionHistoryCount < MAX_REFLECTION_HISTORY) {
        this.reflectionHistoryCount += 1;
      }
    }

    let clockDirection: 1 | -1 = 1;
    let clockSpeed = 1;

    for (const inst of this.instances.values()) {
      if (inst.lifecycle === 'deactivated') continue;

      if (
        inst.cooldownSeconds > 0 &&
        inst.def.id !== 'A20' &&
        inst.def.id !== 'A40' &&
        inst.def.id !== 'A42' &&
        inst.def.id !== 'A47'
      ) {
        inst.cooldownSeconds = Math.max(0, inst.cooldownSeconds - dt);
      }

      // Check elapsed activation conditions
      if (
        inst.lifecycle === 'configured' &&
        inst.activation.type === 'elapsed' &&
        this.elapsedSeconds >= inst.activation.seconds
      ) {
        inst.lifecycle = 'active';
      }

      if (
        inst.lifecycle === 'active' ||
        inst.lifecycle === 'observable' ||
        inst.lifecycle === 'resolved'
      ) {
        inst.elapsedActiveSeconds += dt;
      }

      switch (inst.def.id) {
        case 'A01':
          this.updateA01Mirror(inst, ctx, dt);
          break;
        case 'A13':
          this.updateA13DelayedMirror(inst, ctx, dt);
          break;
        case 'A14':
        case 'A15':
        case 'A16':
          this.updateZoneMirrorAnomaly(inst, ctx, dt);
          break;
        case 'A02':
          if (
            inst.lifecycle === 'active' ||
            inst.lifecycle === 'observable' ||
            inst.lifecycle === 'resolved'
          ) {
            clockDirection = -1;
            clockSpeed = 1;
            if (inst.elapsedActiveSeconds >= 1.5) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = 'clock reversed (-1x)';
          }
          break;
        case 'A20': {
          if (
            inst.lifecycle === 'active' ||
            inst.lifecycle === 'observable' ||
            inst.lifecycle === 'resolved'
          ) {
            const jumpInterval =
              inst.seededParams?.clockJumpIntervalSeconds ?? 5.5;
            const jumpMinutes = inst.seededParams?.clockJumpMinutes ?? 9;
            inst.cooldownSeconds += dt;
            if (inst.cooldownSeconds >= jumpInterval) {
              inst.cooldownSeconds -= jumpInterval;
              this.effectiveClockSeconds += jumpMinutes * 60;
              inst.clockJumpCount += 1;
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = `skipped +${jumpMinutes}m (jumps: ${inst.clockJumpCount})`;
            }
          }
          break;
        }
        case 'A21': {
          if (
            inst.lifecycle === 'active' ||
            inst.lifecycle === 'observable' ||
            inst.lifecycle === 'resolved'
          ) {
            if (
              inst.elapsedActiveSeconds >= 1.2 ||
              ctx.activeInspectionObjectId === 'clock'
            ) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = 'two conflicting hand sets active';
          }
          break;
        }
        case 'A22': {
          const distClock = Math.hypot(
            ctx.playerGround.x - 498,
            ctx.playerGround.y - 208
          );
          const watchingClock =
            ctx.activeInspectionObjectId === 'clock' ||
            (distClock < 115 &&
              (ctx.playerFacing === 'n' ||
                ctx.playerFacing === 'ne' ||
                ctx.playerFacing === 'nw'));
          if (watchingClock) {
            clockSpeed = 0;
            inst.watchedFreezeSeconds += dt;
            inst.watchedWasPaused = true;
            if (inst.watchedFreezeSeconds >= 1.0) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = `frozen while watched (${inst.watchedFreezeSeconds.toFixed(1)}s)`;
          } else {
            clockSpeed = 1;
            inst.watchedWasPaused = false;
            inst.debugDetail = 'advancing when not watched';
          }
          break;
        }
        case 'A03':
          if (ctx.tvIsOn && ctx.tvChannel === 'channel-zero') {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        case 'A17': {
          if (this.frozenTvSnapshot !== null) {
            const movedDist = Math.hypot(
              ctx.playerGround.x - this.frozenTvSnapshot.playerX,
              ctx.playerGround.y - this.frozenTvSnapshot.playerY
            );
            if (
              movedDist >= 42 ||
              ctx.lampIsOn !== this.initialLampStateSnapshot ||
              ctx.wardrobeIsOpen !== this.initialWardrobeStateSnapshot
            ) {
              inst.tvMovedAfterFreeze = true;
            }
          }
          if (ctx.tvIsOn && ctx.tvChannel === 'room') {
            inst.tvHasBeenTurnedOn = true;
            if (
              inst.tvMovedAfterFreeze ||
              ctx.activeInspectionObjectId === 'television'
            ) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
          }
          inst.debugDetail = inst.tvMovedAfterFreeze
            ? 'tv frozen feed diverges from room'
            : 'tv frozen snapshot captured';
          break;
        }
        case 'A18': {
          if (ctx.tvIsOn && ctx.tvChannel === 'room') {
            inst.tvHasBeenTurnedOn = true;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail = `missing furniture: ${inst.seededParams?.missingFurnitureId ?? 'bed'}`;
          break;
        }
        case 'A19': {
          if (ctx.tvIsOn) {
            inst.tvHasBeenTurnedOn = true;
          } else if (inst.tvHasBeenTurnedOn) {
            inst.tvToggledOffAfterOn = true;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail = inst.tvToggledOffAfterOn
            ? 'still broadcasting while off'
            : 'turn tv on then off to observe';
          break;
        }
        case 'A04':
          if (ctx.lampIsOn) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            inst.debugDetail = 'lamp ON -> wrong shadow active';
          } else {
            inst.debugDetail = 'lamp OFF -> shadow absent';
          }
          break;
        case 'A23':
          if (!ctx.lampIsOn) {
            inst.lampTurnedOffObserved = true;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            inst.debugDetail = 'lamp switched off -> glow still burning';
          } else {
            inst.debugDetail = 'toggle lamp off to observe unpowered glow';
          }
          break;
        case 'A24':
          if (ctx.lampIsOn) {
            if (
              inst.elapsedActiveSeconds >= 1.2 ||
              ctx.activeInspectionObjectId === 'lamp'
            ) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = 'light pool displaced to opposite side of room';
          } else {
            inst.debugDetail = 'lamp OFF -> opposite pool absent';
          }
          break;
        case 'A25': {
          if (ctx.lampIsOn) {
            if (inst.lastObservedPlayerX !== null) {
              inst.lampMovedPoolDistance += Math.abs(
                ctx.playerGround.x - inst.lastObservedPlayerX
              );
              if (inst.lastObservedPlayerY !== null) {
                inst.lampMovedPoolDistance += Math.abs(
                  ctx.playerGround.y - inst.lastObservedPlayerY
                );
              }
            }
            inst.lastObservedPlayerX = ctx.playerGround.x;
            inst.lastObservedPlayerY = ctx.playerGround.y;
            if (
              inst.lampMovedPoolDistance >= 28 ||
              inst.elapsedActiveSeconds >= 2.0
            ) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = `light pool tracking player (dist ${Math.round(inst.lampMovedPoolDistance)}px)`;
          } else {
            inst.lastObservedPlayerX = null;
            inst.lastObservedPlayerY = null;
            inst.debugDetail = 'lamp OFF -> following pool absent';
          }
          break;
        }
        case 'A26':
        case 'A28':
          if (ctx.wardrobeIsOpen) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        case 'A27':
          if (ctx.wardrobeIsOpen && inst.wardrobeOpenCount >= 2) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        case 'A29':
        case 'A30':
        case 'A31':
          if (ctx.doorIsOpen) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        case 'A07':
        case 'A32':
        case 'A33':
        case 'A34': {
          const curtainsOpen = ctx.windowCurtainsOpen ?? true;
          const nearWindow =
            Math.hypot(ctx.playerGround.x - 368, ctx.playerGround.y - 205) <
            125;
          if (
            curtainsOpen &&
            (nearWindow || ctx.activeInspectionObjectId === 'window')
          ) {
            if (inst.def.id === 'A34') {
              if (inst.lastObservedPlayerX !== null) {
                inst.moonFollowedDistance += Math.abs(
                  ctx.playerGround.x - inst.lastObservedPlayerX
                );
              }
              inst.lastObservedPlayerX = ctx.playerGround.x;
              if (
                inst.moonFollowedDistance >= 24 ||
                ctx.activeInspectionObjectId === 'window' ||
                inst.elapsedActiveSeconds >= 1.8
              ) {
                inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              }
              inst.debugDetail = `moon tracking X (${Math.round(inst.moonFollowedDistance)}px)`;
            } else {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = `${inst.def.internalName} observed through open window`;
            }
          }
          break;
        }
        case 'A09':
          this.updateA09Desk(inst, ctx, dt);
          break;
        case 'A10':
          this.updateA10Chair(inst, ctx, dt);
          break;
        case 'A11':
          if (
            (inst.lifecycle === 'active' ||
              inst.lifecycle === 'observable' ||
              inst.lifecycle === 'resolved') &&
            !inst.fictionalNoteEmitted
          ) {
            inst.fictionalNoteEmitted = true;
            this.pendingFictionalNote = FICTIONAL_NOTEBOOK_TEXT;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            inst.debugDetail = 'fictional note inserted';
          }
          break;
        case 'A12':
          if (
            inst.lifecycle === 'active' ||
            inst.lifecycle === 'observable' ||
            inst.lifecycle === 'resolved'
          ) {
            clockDirection = -1;
            clockSpeed = 1;
            if (
              inst.pendingRevert !== null &&
              this.elapsedSeconds >= inst.pendingRevert.executeAtElapsed
            ) {
              const rev = inst.pendingRevert;
              inst.pendingRevert = null;
              inst.timeInfectionHasReverted = true;
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              inst.debugDetail = `reverted ${rev.objectId}`;
              this.readyReverts.push({
                objectId: rev.objectId,
                ...(rev.revertToIsOn !== undefined
                  ? { targetIsOn: rev.revertToIsOn }
                  : {}),
                ...(rev.revertToIsOpen !== undefined
                  ? { targetIsOpen: rev.revertToIsOpen }
                  : {}),
              });
            }
          }
          break;
        case 'A35':
          if (
            inst.pillowReturnAtElapsed !== null &&
            this.elapsedSeconds >= inst.pillowReturnAtElapsed
          ) {
            inst.pillowReturnAtElapsed = null;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            inst.debugDetail = 'pillow replaced itself';
            this.readyReverts.push({
              objectId: 'bed',
              targetPillowLifted: false,
            });
          } else if (!ctx.pillowLifted && inst.pillowCycleCount > 0) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          break;
        case 'A36':
        case 'A37':
        case 'A38': {
          const nearBed =
            Math.hypot(ctx.playerGround.x - 730, ctx.playerGround.y - 310) <
            145;
          if (
            nearBed ||
            ctx.activeInspectionObjectId === 'bed' ||
            inst.elapsedActiveSeconds >= 1.5
          ) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail = `${inst.def.internalName} visible`;
          break;
        }
        case 'A40': {
          inst.cooldownSeconds += dt;
          if (inst.cooldownSeconds >= 2.2) {
            inst.cooldownSeconds -= 2.2;
            inst.deskRewriteIndex =
              (inst.deskRewriteIndex + 1) % DESK_REWRITING_PHRASES.length;
            if (
              ctx.activeInspectionObjectId === 'desk' ||
              Math.hypot(ctx.playerGround.x - 368, ctx.playerGround.y - 238) <
                115
            ) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
          }
          inst.debugDetail = `desk phrase #${inst.deskRewriteIndex + 1}`;
          break;
        }
        case 'A41': {
          if (
            ctx.activeInspectionObjectId === 'desk' ||
            Math.hypot(ctx.playerGround.x - 368, ctx.playerGround.y - 238) <
              125 ||
            inst.elapsedActiveSeconds >= 1.5
          ) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail = 'mug tilted sideways without spilling';
          break;
        }
        case 'A42': {
          if (
            inst.lifecycle === 'active' ||
            inst.lifecycle === 'observable' ||
            inst.lifecycle === 'resolved'
          ) {
            inst.cooldownSeconds += dt;
            if (inst.cooldownSeconds >= 3.2 && inst.deskMugCount < 4) {
              inst.cooldownSeconds -= 3.2;
              inst.deskMugCount += 1;
            }
            if (inst.deskMugCount >= 2) {
              inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            }
            inst.debugDetail = `desk mugs multiplied (${inst.deskMugCount})`;
          }
          break;
        }
        case 'A43': {
          if (
            Math.hypot(ctx.playerGround.x - 368, ctx.playerGround.y - 278) >
              42 &&
            inst.elapsedActiveSeconds >= 1.2
          ) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail = 'chair swiveling to watch player';
          break;
        }
        case 'A44': {
          if (inst.elapsedActiveSeconds >= 1.2) {
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail = 'chair hovering above floor';
          break;
        }
        case 'A45': {
          const distChair = Math.hypot(
            ctx.playerGround.x - 368,
            ctx.playerGround.y - 278
          );
          if (distChair <= 130) {
            inst.chairApproachToggled = true;
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
          }
          inst.debugDetail =
            distChair <= 130
              ? 'chair vanished at close range'
              : 'chair visible from afar';
          break;
        }
        case 'A46': {
          if (
            (inst.lifecycle === 'active' ||
              inst.lifecycle === 'observable' ||
              inst.lifecycle === 'resolved') &&
            !inst.fictionalNoteEmitted
          ) {
            inst.fictionalNoteEmitted = true;
            inst.fictionalRepeatCount = 3;
            for (let i = 0; i < 3; i += 1) {
              this.pendingFictionalLogActions.push({
                mode: 'add',
                anomalyId: 'A46',
                objectLabel: 'Desk Light',
                text: FICTIONAL_REPEATING_ENTRY,
              });
            }
            inst.lifecycle = this.promoteToObservable(inst.lifecycle);
            inst.debugDetail = 'repeating fictional entries emitted (x3)';
          }
          break;
        }
        case 'A47': {
          if (
            inst.lifecycle === 'active' ||
            inst.lifecycle === 'observable' ||
            inst.lifecycle === 'resolved'
          ) {
            if (!inst.fictionalNoteEmitted) {
              inst.fictionalNoteEmitted = true;
              inst.fictionalDateIndex = 0;
              this.pendingFictionalLogActions.push({
                mode: 'add',
                anomalyId: 'A47',
                objectLabel: 'Wall Log',
                text: 'Evening log verification entry.',
                clockFormattedOverride: IMPOSSIBLE_LOG_DATES[0] ?? '1994-11-31',
              });
            } else {
              inst.cooldownSeconds += dt;
              if (inst.cooldownSeconds >= 2.5) {
                inst.cooldownSeconds -= 2.5;
                inst.fictionalDateIndex =
                  (inst.fictionalDateIndex + 1) % IMPOSSIBLE_LOG_DATES.length;
                this.pendingFictionalLogActions.push({
                  mode: 'update',
                  anomalyId: 'A47',
                  objectLabel: 'Wall Log',
                  text: 'Evening log verification entry.',
                  clockFormattedOverride:
                    IMPOSSIBLE_LOG_DATES[inst.fictionalDateIndex] ??
                    '2087-02-30',
                });
                inst.lifecycle = this.promoteToObservable(inst.lifecycle);
              }
            }
            inst.debugDetail = `impossible log date: ${IMPOSSIBLE_LOG_DATES[inst.fictionalDateIndex] ?? ''}`;
          }
          break;
        }
        case 'A48': {
          if (
            (inst.lifecycle === 'active' ||
              inst.lifecycle === 'observable' ||
              inst.lifecycle === 'resolved') &&
            !inst.fictionalNoteEmitted
          ) {
            inst.fictionalNoteEmitted = true;
            this.pendingFictionalLogActions.push({
              mode: 'add',
              anomalyId: 'A48',
              objectLabel: 'Pre-Log',
              text: FICTIONAL_PREDICTION_TEXT,
              clockFormattedOverride: 'PRE 09:58:00',
            });
            inst.debugDetail = 'predictive entry seeded before player action';
          }
          break;
        }
        default:
          break;
      }
    }

    // Continuous deterministic progression (never jumps on activation)
    this.effectiveClockSeconds += dt * clockDirection * clockSpeed;

    return this.buildVisualOverrides(ctx, clockDirection, clockSpeed);
  }

  private updateA13DelayedMirror(
    inst: InstanceRuntime,
    ctx: AnomalyTickContext,
    dt: number
  ): void {
    const zone = BEDROOM_MIRROR_CONFIG.observationZone;
    const inZone =
      (ctx.playerGround.x >= zone.x &&
        ctx.playerGround.x <= zone.x + zone.width &&
        ctx.playerGround.y >= zone.y &&
        ctx.playerGround.y <= zone.y + zone.height) ||
      ctx.activeInspectionObjectId === 'mirror';

    inst.inObservationZone = inZone;
    if (inZone) {
      inst.dwellSeconds += dt;
      const delaySec = inst.seededParams?.activationDelaySeconds ?? 2.4;
      const sample = this.getDelayedReflectionSample(delaySec);
      const current = computeMirrorReflectionState(
        ctx.playerGround,
        ctx.playerFacing,
        ctx.playerIsMoving,
        BEDROOM_MIRROR_CONFIG
      );
      if (
        sample !== null &&
        (Math.abs(sample.worldX - current.worldX) >= 3 ||
          sample.isMoving !== ctx.playerIsMoving ||
          sample.facing !== current.facing ||
          inst.dwellSeconds >= delaySec)
      ) {
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }
      inst.debugDetail = `delayed reflection (-${delaySec.toFixed(1)}s)`;
    }
  }

  private updateZoneMirrorAnomaly(
    inst: InstanceRuntime,
    ctx: AnomalyTickContext,
    dt: number
  ): void {
    const zone = BEDROOM_MIRROR_CONFIG.observationZone;
    const inZone =
      (ctx.playerGround.x >= zone.x &&
        ctx.playerGround.x <= zone.x + zone.width &&
        ctx.playerGround.y >= zone.y &&
        ctx.playerGround.y <= zone.y + zone.height) ||
      ctx.activeInspectionObjectId === 'mirror';

    inst.inObservationZone = inZone;
    if (inZone) {
      inst.dwellSeconds += dt;
      const threshold =
        inst.activation.type === 'observation_zone'
          ? (inst.activation.dwellSeconds ?? 0.6)
          : 0.6;
      if (inst.dwellSeconds >= threshold) {
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }
      inst.debugDetail = `${inst.def.internalName} observed`;
    }
  }

  private getDelayedReflectionSample(
    delaySeconds: number
  ): ReflectionHistorySample | null {
    if (this.reflectionHistoryCount === 0) return null;
    const targetTime = this.elapsedSeconds - delaySeconds;
    const oldestIdx =
      this.reflectionHistoryCount < MAX_REFLECTION_HISTORY
        ? 0
        : this.reflectionHistoryHead;

    let best: ReflectionHistorySample | null = null;
    for (let i = 0; i < this.reflectionHistoryCount; i += 1) {
      const idx = (oldestIdx + i) % MAX_REFLECTION_HISTORY;
      const s = this.reflectionHistory[idx];
      if (s === undefined) continue;
      if (s.time <= targetTime) {
        best = s;
      } else {
        break;
      }
    }
    return best ?? this.reflectionHistory[oldestIdx] ?? null;
  }

  private updateA01Mirror(
    inst: InstanceRuntime,
    ctx: AnomalyTickContext,
    dt: number
  ): void {
    const zone = BEDROOM_MIRROR_CONFIG.observationZone;
    const inZone =
      (ctx.playerGround.x >= zone.x &&
        ctx.playerGround.x <= zone.x + zone.width &&
        ctx.playerGround.y >= zone.y &&
        ctx.playerGround.y <= zone.y + zone.height) ||
      ctx.activeInspectionObjectId === 'mirror';

    if (inZone) {
      inst.inObservationZone = true;
      inst.dwellSeconds += dt;
      inst.lingerSeconds = 2.6;
      const threshold =
        inst.activation.type === 'observation_zone'
          ? (inst.activation.dwellSeconds ?? 1.8)
          : 1.8;

      if (inst.dwellSeconds >= threshold) {
        if (inst.lifecycle === 'configured') {
          inst.lifecycle = 'active';
        }
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      }
    } else {
      inst.inObservationZone = false;
      if (inst.lingerSeconds > 0) {
        inst.lingerSeconds = Math.max(0, inst.lingerSeconds - dt);
      }
    }

    if (
      inst.lifecycle === 'active' ||
      inst.lifecycle === 'observable' ||
      inst.lifecycle === 'resolved'
    ) {
      inst.reflectionPhase += dt * 1.9;
      inst.debugDetail = inZone
        ? 'reflection acting independently'
        : inst.lingerSeconds > 0
          ? 'reflection lingering after exit'
          : 'armed (awaiting observation)';
    } else {
      inst.debugDetail = `mirror dwell ${inst.dwellSeconds.toFixed(1)}s`;
    }
  }

  private updateA09Desk(
    inst: InstanceRuntime,
    ctx: AnomalyTickContext,
    dt: number
  ): void {
    const deskX = 368;
    const deskY = 238;
    const dist = Math.hypot(
      ctx.playerGround.x - deskX,
      ctx.playerGround.y - deskY
    );
    const lookingNorthAtDesk =
      dist < 105 &&
      (ctx.playerFacing === 'n' ||
        ctx.playerFacing === 'ne' ||
        ctx.playerFacing === 'nw');
    const isInspectingDesk = ctx.activeInspectionObjectId === 'desk';

    if (lookingNorthAtDesk || isInspectingDesk) {
      inst.lookAwaySeconds = 0;
      return;
    }

    const threshold =
      inst.activation.type === 'look_away'
        ? inst.activation.durationSeconds
        : 2.0;

    inst.lookAwaySeconds += dt;
    if (inst.lookAwaySeconds >= threshold && inst.cooldownSeconds <= 0) {
      inst.lookAwaySeconds = 0;
      inst.cooldownSeconds = 4.5;
      inst.deskArrangement =
        inst.deskArrangement === 0 ? 1 : inst.deskArrangement === 1 ? 2 : 0;
      inst.lifecycle = this.promoteToObservable(inst.lifecycle);
      inst.debugDetail = `desk arrangement #${inst.deskArrangement}`;
    }
  }

  private updateA10Chair(
    inst: InstanceRuntime,
    ctx: AnomalyTickContext,
    dt: number
  ): void {
    const currentSpot =
      CHAIR_WANDER_SPOTS[inst.chairSpotIndex] ?? CHAIR_WANDER_SPOTS[0];
    if (currentSpot === undefined) return;

    const dist = Math.hypot(
      ctx.playerGround.x - currentSpot.x,
      ctx.playerGround.y - currentSpot.y
    );
    const facingTowardChair =
      (ctx.playerGround.y > currentSpot.y &&
        (ctx.playerFacing === 'n' ||
          ctx.playerFacing === 'ne' ||
          ctx.playerFacing === 'nw')) ||
      (ctx.playerGround.y < currentSpot.y &&
        (ctx.playerFacing === 's' ||
          ctx.playerFacing === 'se' ||
          ctx.playerFacing === 'sw'));

    if (dist < 140 || facingTowardChair) {
      inst.lookAwaySeconds = 0;
      return;
    }

    const threshold =
      inst.activation.type === 'look_away'
        ? inst.activation.durationSeconds
        : 2.8;
    inst.lookAwaySeconds += dt;

    if (inst.lookAwaySeconds >= threshold && inst.cooldownSeconds <= 0) {
      const nextIndex = (inst.chairSpotIndex + 1) % CHAIR_WANDER_SPOTS.length;
      const candidateSpot = CHAIR_WANDER_SPOTS[nextIndex];
      if (
        candidateSpot !== undefined &&
        this.isChairSpotSafe(candidateSpot, ctx.playerGround)
      ) {
        inst.chairSpotIndex = nextIndex;
        inst.lookAwaySeconds = 0;
        inst.cooldownSeconds = 6.0;
        inst.lifecycle = this.promoteToObservable(inst.lifecycle);
        this.pendingChairRelocation = candidateSpot;
        inst.debugDetail = `chair moved to (${candidateSpot.x}, ${candidateSpot.y})`;
      }
    }
  }

  private isChairSpotSafe(spot: Point2D, playerGround: Point2D): boolean {
    const chairRect: Rect = {
      x: spot.x - 20,
      y: spot.y - 32,
      width: 40,
      height: 32,
    };
    const playerRect: Rect = {
      x: playerGround.x - 16,
      y: playerGround.y - 18,
      width: 32,
      height: 20,
    };
    if (rectsOverlap(chairRect, playerRect)) {
      return false;
    }

    const floor = this.room.dimensions.floorBounds;
    if (
      chairRect.x < floor.x ||
      chairRect.y < floor.y ||
      chairRect.x + chairRect.width > floor.x + floor.width ||
      chairRect.y + chairRect.height > floor.y + floor.height
    ) {
      return false;
    }

    for (const obj of this.room.objects) {
      if (obj.id === 'chair' || obj.footprint === null) continue;
      const otherRect = footprintToWorldRect(
        obj.groundPosition.x,
        obj.groundPosition.y,
        obj.footprint
      );
      if (rectsOverlap(chairRect, otherRect)) {
        return false;
      }
    }

    return true;
  }

  private buildVisualOverrides(
    ctx: AnomalyTickContext,
    clockDirection: 1 | -1,
    clockSpeed: number
  ): AnomalyVisualOverrides {
    const a01 = this.instances.get('A01');
    let reflectionOverride: AnomalyVisualOverrides['reflectionOverride'];
    if (
      a01 !== undefined &&
      (a01.lifecycle === 'observable' || a01.lifecycle === 'resolved') &&
      (a01.inObservationZone || a01.lingerSeconds > 0)
    ) {
      const wave = Math.sin(a01.reflectionPhase);
      const glass = BEDROOM_MIRROR_CONFIG.glassRect;
      // Distinct divergence: walks sideways & turns east/west + waves arm even while player is still!
      const independentX = glass.x + glass.width / 2 + wave * 9;
      const facingIndep: FacingDirection =
        wave > 0.25 ? 'e' : wave < -0.25 ? 'w' : 'n';

      reflectionOverride = {
        visible: true,
        worldX: independentX,
        facing: facingIndep,
        isMoving: Math.abs(Math.cos(a01.reflectionPhase)) > 0.35,
        armWaveAngle: -2.2 + Math.sin(a01.reflectionPhase * 3.1) * 0.45,
        alpha: a01.inObservationZone ? 0.78 : 0.55,
      };
    }

    const a13 = this.instances.get('A13');
    if (a13 !== undefined && a13.inObservationZone) {
      const delaySec = a13.seededParams?.activationDelaySeconds ?? 2.4;
      const delayed = this.getDelayedReflectionSample(delaySec);
      if (delayed !== null) {
        reflectionOverride = {
          visible: true,
          worldX: delayed.worldX,
          worldY: delayed.worldY,
          facing: delayed.facing,
          isMoving: delayed.isMoving,
          scale: delayed.scale,
          alpha: 0.72,
        };
      }
    }

    const a14 = this.instances.get('A14');
    if (a14 !== undefined && a14.lifecycle !== 'deactivated') {
      reflectionOverride = {
        visible: false,
        alpha: 0,
      };
    }

    const a15 = this.instances.get('A15');
    if (a15 !== undefined && a15.inObservationZone) {
      const rawVar = a15.seededParams?.variant;
      const appearanceVariant: MirrorAppearanceVariant =
        rawVar === 'hat' || rawVar === 'crimson-coat' || rawVar === 'tall-crest'
          ? rawVar
          : 'hat';
      reflectionOverride = {
        visible: true,
        appearanceVariant,
      };
    }

    const a16 = this.instances.get('A16');
    if (a16 !== undefined && a16.inObservationZone) {
      const current = computeMirrorReflectionState(
        ctx.playerGround,
        ctx.playerFacing,
        ctx.playerIsMoving,
        BEDROOM_MIRROR_CONFIG
      );
      const glass = BEDROOM_MIRROR_CONFIG.glassRect;
      const offset = current.worldX > glass.x + glass.width / 2 ? -9 : 9;
      reflectionOverride = {
        visible: true,
        extraFigureVisible: true,
        extraFigureX: Math.max(
          glass.x + 7,
          Math.min(glass.x + glass.width - 7, current.worldX + offset)
        ),
      };
    }

    const a03 = this.instances.get('A03');
    const tvHiddenChannelUnlocked =
      a03 !== undefined &&
      (a03.lifecycle === 'active' ||
        a03.lifecycle === 'observable' ||
        a03.lifecycle === 'resolved') &&
      a03.tvChannelCyclingCount >= 3;

    const a17 = this.instances.get('A17');
    const a18 = this.instances.get('A18');
    const a19 = this.instances.get('A19');
    let tvFeedOverride: TvOverrideFeedMode | undefined;
    let tvMissingFurnitureId: 'bed' | 'wardrobe' | 'desk' | undefined;
    let tvStillBroadcastingActive = false;

    if (
      a17 !== undefined &&
      a17.lifecycle !== 'deactivated' &&
      ctx.tvChannel === 'room'
    ) {
      tvFeedOverride = 'frozen-room';
    } else if (
      a18 !== undefined &&
      a18.lifecycle !== 'deactivated' &&
      ctx.tvChannel === 'room'
    ) {
      tvFeedOverride = 'missing-furniture';
      const rawMissing = a18.seededParams?.missingFurnitureId;
      tvMissingFurnitureId =
        rawMissing === 'bed' ||
        rawMissing === 'wardrobe' ||
        rawMissing === 'desk'
          ? rawMissing
          : 'bed';
    } else if (
      a19 !== undefined &&
      a19.lifecycle !== 'deactivated' &&
      !ctx.tvIsOn &&
      a19.tvHasBeenTurnedOn
    ) {
      tvFeedOverride = 'still-broadcasting';
      tvStillBroadcastingActive = true;
    }

    const a21 = this.instances.get('A21');
    const clockSecondaryOffsetSeconds =
      a21 !== undefined && a21.lifecycle !== 'deactivated'
        ? Number(a21.seededParams?.variant ?? '15900') || 15900
        : undefined;

    const a04 = this.instances.get('A04');
    const lampWrongShadowActive =
      a04 !== undefined && a04.lifecycle !== 'deactivated' && ctx.lampIsOn;

    const a23 = this.instances.get('A23');
    const lampUnpoweredGlow =
      a23 !== undefined && a23.lifecycle !== 'deactivated' && !ctx.lampIsOn;

    const a24 = this.instances.get('A24');
    const a25 = this.instances.get('A25');
    const lampLightPoolOpposite =
      a24 !== undefined && a24.lifecycle !== 'deactivated' && ctx.lampIsOn;
    const lampLightPoolFollowing =
      a25 !== undefined && a25.lifecycle !== 'deactivated' && ctx.lampIsOn;
    let lampLightPoolPosition: Point2D | null = null;
    if (lampLightPoolOpposite) {
      lampLightPoolPosition = { x: 268, y: 404 };
    } else if (lampLightPoolFollowing) {
      lampLightPoolPosition = {
        x: Math.max(195, Math.min(755, ctx.playerGround.x)),
        y: Math.max(245, Math.min(515, ctx.playerGround.y + 4)),
      };
    }

    const a05 = this.instances.get('A05');
    const a26 = this.instances.get('A26');
    const a27 = this.instances.get('A27');
    const a28 = this.instances.get('A28');
    const wardrobeNestedDepth =
      a05 !== undefined && a05.wardrobeDepth > 0 ? a05.wardrobeDepth : 0;
    let wardrobeInteriorMode: WardrobeInteriorMode | undefined;
    let wardrobeContentVariant: 0 | 1 | 2 | undefined;
    if (wardrobeNestedDepth > 0) {
      wardrobeInteriorMode = 'nested';
    } else if (a26 !== undefined && a26.lifecycle !== 'deactivated') {
      wardrobeInteriorMode = 'flooded';
    } else if (a27 !== undefined && a27.lifecycle !== 'deactivated') {
      wardrobeInteriorMode = 'changing';
      wardrobeContentVariant = a27.wardrobeContentVariant;
    } else if (a28 !== undefined && a28.lifecycle !== 'deactivated') {
      wardrobeInteriorMode = 'floating-clothes';
    }

    const a06 = this.instances.get('A06');
    const a29 = this.instances.get('A29');
    const a30 = this.instances.get('A30');
    const a31 = this.instances.get('A31');
    const doorImpossibleView =
      a06 !== undefined && a06.lifecycle !== 'deactivated';
    let doorInteriorMode: DoorInteriorMode | undefined;
    let doorOtherWorldVariant: 'ocean' | 'void' | undefined;
    if (doorImpossibleView) {
      doorInteriorMode = 'bedroom-loop';
    } else if (a29 !== undefined && a29.lifecycle !== 'deactivated') {
      doorInteriorMode = 'other-world';
      doorOtherWorldVariant =
        a29.seededParams?.variant === 'void' ? 'void' : 'ocean';
    } else if (a30 !== undefined && a30.lifecycle !== 'deactivated') {
      doorInteriorMode = 'bedroom-altered';
    } else if (a31 !== undefined && a31.lifecycle !== 'deactivated') {
      doorInteriorMode = 'brick-wall';
    }

    const a07 = this.instances.get('A07');
    const a32 = this.instances.get('A32');
    const a33 = this.instances.get('A33');
    const a34 = this.instances.get('A34');
    const windowInverted = a07 !== undefined && a07.lifecycle !== 'deactivated';
    let windowMode: WindowVisualMode | undefined;
    let windowMoonNormX: number | undefined;
    if (windowInverted) {
      windowMode = 'inverted';
    } else if (a32 !== undefined && a32.lifecycle !== 'deactivated') {
      windowMode = 'impossible-weather';
    } else if (a33 !== undefined && a33.lifecycle !== 'deactivated') {
      windowMode = 'inside-outside';
    } else if (a34 !== undefined && a34.lifecycle !== 'deactivated') {
      windowMode = 'following-moon';
      windowMoonNormX = Math.max(
        0,
        Math.min(1, (ctx.playerGround.x - 160) / (760 - 160))
      );
    }

    const a08 = this.instances.get('A08');
    let pillowNote: AnomalyVisualOverrides['pillowNote'] = ctx.pillowLifted
      ? { visible: true, text: 'Remember to water the plant.', cycleIndex: 0 }
      : null;
    if (a08 !== undefined && a08.pillowCycleCount > 0 && ctx.pillowLifted) {
      const idx = (a08.pillowCycleCount - 1) % PILLOW_NOTE_SEQUENCE.length;
      pillowNote = {
        visible: true,
        text: PILLOW_NOTE_SEQUENCE[idx] ?? 'You found it.',
        cycleIndex: idx,
      };
    }

    const a09 = this.instances.get('A09');
    const deskArrangement = a09 !== undefined ? a09.deskArrangement : 0;

    const a10 = this.instances.get('A10');
    const chairPosition =
      a10 !== undefined && a10.chairSpotIndex > 0
        ? (CHAIR_WANDER_SPOTS[a10.chairSpotIndex] ?? null)
        : null;

    const a11 = this.instances.get('A11');
    const fictionalNotebookEntry =
      a11 !== undefined && a11.fictionalNoteEmitted
        ? FICTIONAL_NOTEBOOK_TEXT
        : null;

    const a12 = this.instances.get('A12');
    const timeInfectionTargetId =
      a12 !== undefined ? a12.timeInfectionLastTarget : null;

    const a36 = this.instances.get('A36');
    const bedUnderneathBumpActive =
      a36 !== undefined && a36.lifecycle !== 'deactivated';
    const bedBumpPhase = bedUnderneathBumpActive
      ? this.elapsedSeconds
      : undefined;

    const a37 = this.instances.get('A37');
    const bedPillowFloating =
      a37 !== undefined && a37.lifecycle !== 'deactivated';

    const a38 = this.instances.get('A38');
    const bedImpossibleExtended =
      a38 !== undefined && a38.lifecycle !== 'deactivated';

    const a39 = this.instances.get('A39');
    const deskEndlessPageActive =
      a39 !== undefined && a39.lifecycle !== 'deactivated';

    const a40 = this.instances.get('A40');
    const deskRewritingText =
      a40 !== undefined && a40.lifecycle !== 'deactivated'
        ? (DESK_REWRITING_PHRASES[a40.deskRewriteIndex] ??
          DESK_REWRITING_PHRASES[0])
        : undefined;

    const a41 = this.instances.get('A41');
    const deskMugTilted = a41 !== undefined && a41.lifecycle !== 'deactivated';

    const a42 = this.instances.get('A42');
    const deskMugCount =
      a42 !== undefined && a42.lifecycle !== 'deactivated'
        ? a42.deskMugCount
        : undefined;

    const a43 = this.instances.get('A43');
    let chairFacingDir: 'n' | 's' | 'e' | 'w' | undefined;
    if (a43 !== undefined && a43.lifecycle !== 'deactivated') {
      const dx = ctx.playerGround.x - 368;
      const dy = ctx.playerGround.y - 278;
      if (Math.abs(dx) >= Math.abs(dy)) {
        chairFacingDir = dx >= 0 ? 'e' : 'w';
      } else {
        chairFacingDir = dy >= 0 ? 's' : 'n';
      }
    }

    const a44 = this.instances.get('A44');
    const chairElevationOffset =
      a44 !== undefined && a44.lifecycle !== 'deactivated' ? 18 : undefined;

    const a45 = this.instances.get('A45');
    const chairEmptyHidden =
      a45 !== undefined &&
      a45.lifecycle !== 'deactivated' &&
      Math.hypot(ctx.playerGround.x - 368, ctx.playerGround.y - 278) <= 130;

    return {
      ...(reflectionOverride !== undefined ? { reflectionOverride } : {}),
      clockDirection,
      clockSpeed,
      ...(clockSecondaryOffsetSeconds !== undefined
        ? { clockSecondaryOffsetSeconds }
        : {}),
      tvHiddenChannelUnlocked,
      tvChannelZeroActive: ctx.tvIsOn && ctx.tvChannel === 'channel-zero',
      ...(ctx.tvChannel === 'room'
        ? {
            tvRoomSnapshot: {
              // Bounded 8 x 6 marker positions keep the world texture cache finite.
              playerX:
                100 +
                Math.max(
                  0,
                  Math.min(7, Math.round((ctx.playerGround.x - 100) / 100))
                ) *
                  100,
              playerY:
                180 +
                Math.max(
                  0,
                  Math.min(5, Math.round((ctx.playerGround.y - 180) / 90))
                ) *
                  90,
              lampOn: ctx.lampIsOn,
              wardrobeOpen: ctx.wardrobeIsOpen,
            },
          }
        : {}),
      ...(tvFeedOverride !== undefined ? { tvFeedOverride } : {}),
      ...(tvFeedOverride === 'frozen-room' && this.frozenTvSnapshot !== null
        ? { tvFrozenSnapshot: this.frozenTvSnapshot }
        : {}),
      ...(tvMissingFurnitureId !== undefined ? { tvMissingFurnitureId } : {}),
      ...(tvStillBroadcastingActive ? { tvStillBroadcastingActive: true } : {}),
      lampWrongShadowActive,
      lampShadowSourceId: lampWrongShadowActive ? 'chair' : null,
      ...(lampUnpoweredGlow ? { lampUnpoweredGlow: true } : {}),
      ...(lampLightPoolPosition !== null ? { lampLightPoolPosition } : {}),
      ...(lampLightPoolOpposite ? { lampLightPoolOpposite: true } : {}),
      ...(lampLightPoolFollowing ? { lampLightPoolFollowing: true } : {}),
      wardrobeNestedDepth,
      ...(wardrobeInteriorMode !== undefined ? { wardrobeInteriorMode } : {}),
      ...(wardrobeContentVariant !== undefined
        ? { wardrobeContentVariant }
        : {}),
      ...(wardrobeInteriorMode === 'floating-clothes'
        ? { wardrobeFloatFrame: Math.floor(this.elapsedSeconds * 2) % 4 }
        : {}),
      doorImpossibleView,
      ...(doorInteriorMode !== undefined ? { doorInteriorMode } : {}),
      ...(doorOtherWorldVariant !== undefined ? { doorOtherWorldVariant } : {}),
      windowInverted,
      ...(windowMode !== undefined ? { windowMode } : {}),
      ...(windowMoonNormX !== undefined ? { windowMoonNormX } : {}),
      pillowNote,
      ...(bedUnderneathBumpActive ? { bedUnderneathBumpActive: true } : {}),
      ...(bedBumpPhase !== undefined ? { bedBumpPhase } : {}),
      ...(bedPillowFloating ? { bedPillowFloating: true } : {}),
      ...(bedImpossibleExtended ? { bedImpossibleExtended: true } : {}),
      deskArrangement,
      ...(deskEndlessPageActive ? { deskEndlessPageActive: true } : {}),
      ...(deskRewritingText !== undefined ? { deskRewritingText } : {}),
      ...(deskMugTilted ? { deskMugTilted: true } : {}),
      ...(deskMugCount !== undefined ? { deskMugCount } : {}),
      chairPosition,
      ...(chairFacingDir !== undefined ? { chairFacingDir } : {}),
      ...(chairElevationOffset !== undefined ? { chairElevationOffset } : {}),
      ...(chairEmptyHidden ? { chairEmptyHidden: true } : {}),
      fictionalNotebookEntry,
      timeInfectionTargetId,
    };
  }

  private promoteToObservable(
    lifecycle: AnomalyLifecycleState
  ): AnomalyLifecycleState {
    if (lifecycle === 'resolved' || lifecycle === 'deactivated') {
      return lifecycle;
    }
    return 'observable';
  }
}
