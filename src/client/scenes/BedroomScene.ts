import * as Phaser from 'phaser';
import { measureGroundMotion } from '../core/groundMotion.ts';
import { BEDROOM_MIRROR_CONFIG } from '../core/reflection.ts';
import {
  findSafeGroundPosition,
  resolvePhysicalRoom,
} from '../core/roomPhysics.ts';
import {
  getDisplayDensity,
  installSharpText,
} from '../render/displayDensity.ts';
import { SoundCueService } from '../audio/soundCueService.ts';
import { DEFAULT_ANOMALY_REGISTRY } from '../core/anomalyDefinitions.ts';
import { AnomalyEngine } from '../core/anomalyEngine.ts';
import type {
  AnomalyVisualOverrides,
  ScenarioManifest,
} from '../core/anomalyTypes.ts';
import { BEDROOM_ROOM } from '../core/bedroomRoom.ts';
import {
  BEDROOM_VISUAL_BOUNDS,
  computeCameraFraming,
  interpolateCameraZoom,
  stepInspectionZoom,
  type CameraFraming,
  type CameraMode,
} from '../core/cameraLayout.ts';
import {
  buildEvidenceSnapshot,
  getDeductionChoiceLabel,
  getReportableObjectLabel,
  validateDeduction,
  type DeductionSubmission,
  type DeductionValidationStatus,
} from '../core/deduction.ts';
import { TypedEventBus, type GameplayEventMap } from '../core/events.ts';
import { DEV_CONTROLS_ENABLED } from '../core/featureFlags.ts';
import { evaluateHybridReportSync } from '../core/hybridDeductionEvaluator.ts';
import {
  buildBlockingObstacles,
  evaluateNearbyInteractions,
  findClickableObjectInRange,
} from '../core/interaction.ts';
import { InvestigationLog } from '../core/investigationLog.ts';
import {
  DEFAULT_MOVEMENT_CONFIG,
  stepMovementVelocity,
  type FacingDirection,
} from '../core/movement.ts';
import {
  applyObjectAction,
  computeClockReading,
  DEFAULT_CLOCK_START_SECONDS,
  describeObjectState,
  getPrimaryPromptInfo,
  SessionObjectStateStore,
} from '../core/objectState.ts';
import {
  isCharacterOccludedBy,
  stepOcclusionAlpha,
  type OcclusionTarget,
} from '../core/occlusion.ts';
import { PALETTE } from '../core/palette.ts';
import type { Point2D, Rect, RoomDefinition } from '../core/roomTypes.ts';
import {
  resolveFootprintWorldRect,
  validateRoomDefinition,
} from '../core/roomValidation.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_NORMAL,
  SCENARIO_SHOWCASE_THREE,
  SCENARIO_TIME_INFECTION,
} from '../core/scenarios.ts';
import {
  createPracticeSessionManifest,
  createRandomStandardSession,
  SESSION_STANDARD_THREE,
  SESSION_TUTORIAL,
  validateSessionManifest,
} from '../core/sessionManifests.ts';
import { InvestigationSessionManager } from '../core/sessionManager.ts';
import type {
  DraftDeduction,
  SessionManifest,
  SessionState,
} from '../core/sessionTypes.ts';
import { TutorialController } from '../core/tutorial.ts';
import { PlayerInputController } from '../input/inputController.ts';
import { isTextInputFocused } from '../input/inputIsolation.ts';
import { VirtualControlsOverlay } from '../input/virtualJoystick.ts';
import {
  createCharacterVisual,
  PLAYER_FOOTPRINT,
  PLAYER_VISUAL_SIZE,
  type CharacterVisualController,
} from '../render/characterRenderer.ts';
import { MirrorReflectionRenderer } from '../render/mirrorReflectionRenderer.ts';
import type { RenderedRoomObject } from '../render/roomObjectFactory.ts';
import { renderRoomEnvironment } from '../render/roomRenderer.ts';
import { ConfirmModal } from '../ui/confirmModal.ts';
import { DebugOverlay } from '../ui/debugOverlay.ts';
import { HudOverlay } from '../ui/hudOverlay.ts';
import { InspectionModal } from '../ui/inspectionModal.ts';
import { InteractionPromptOverlay } from '../ui/interactionPrompt.ts';
import { ObservationLogOverlay } from '../ui/observationLogOverlay.ts';
import {
  ReportModal,
  type ReportModalSubmitOutcome,
} from '../ui/reportModal.ts';
import { ResultsModal } from '../ui/resultsModal.ts';
import { completedSessionProvider } from '../services/evaluation.ts';
import { StartMenuOverlay } from '../ui/startMenuOverlay.ts';
import { SubmitRealityModal } from '../ui/submitRealityModal.ts';
import { TransitionOverlay } from '../ui/transitionOverlay.ts';
import { TutorialOverlay } from '../ui/tutorialOverlay.ts';
import { ZoomControlsOverlay } from '../ui/zoomControls.ts';

type OccludableEntry = {
  target: OcclusionTarget;
  readonly rendered: RenderedRoomObject;
  alpha: number;
};

function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Playable 2.5D bedroom scene coordinating rendering, physics, depth sorting,
 * occlusion, camera framing, object interaction, anomaly simulation, session
 * progression across multiple realities, tutorial, and reporting UI.
 */
export class BedroomScene extends Phaser.Scene {
  private readonly room: RoomDefinition = BEDROOM_ROOM;

  private eventBus = new TypedEventBus<GameplayEventMap>();
  private stateStore = new SessionObjectStateStore(BEDROOM_ROOM);
  private investigationLog = new InvestigationLog(DEFAULT_CLOCK_START_SECONDS);
  private anomalyEngine = new AnomalyEngine(
    BEDROOM_ROOM,
    DEFAULT_ANOMALY_REGISTRY
  );
  private sessionManager = new InvestigationSessionManager(
    SESSION_STANDARD_THREE,
    DEFAULT_ANOMALY_REGISTRY
  );
  private tutorialController = new TutorialController();
  private soundService: SoundCueService | null = null;
  private blockingObstacles = buildBlockingObstacles(BEDROOM_ROOM);
  private physicalRoom = BEDROOM_ROOM;
  private physicalSignature = '';

  private uiCamera: Phaser.Cameras.Scene2D.Camera | null = null;
  private playerCollider: Phaser.GameObjects.Zone | null = null;
  private playerBody: Phaser.Physics.Arcade.Body | null = null;
  private staticZonesById = new Map<string, Phaser.GameObjects.Zone>();
  private characterVisual: CharacterVisualController | null = null;
  private mirrorReflection: MirrorReflectionRenderer | null = null;
  private previousMotionGround: Point2D | null = null;
  private renderedObjectsById = new Map<string, RenderedRoomObject>();

  private virtualControls: VirtualControlsOverlay | null = null;
  private inputController: PlayerInputController | null = null;
  private startMenuOverlay: StartMenuOverlay | null = null;
  private hudOverlay: HudOverlay | null = null;
  private zoomControls: ZoomControlsOverlay | null = null;
  private interactionPrompt: InteractionPromptOverlay | null = null;
  private inspectionModal: InspectionModal | null = null;
  private observationLogOverlay: ObservationLogOverlay | null = null;
  private reportModal: ReportModal | null = null;
  private submitRealityModal: SubmitRealityModal | null = null;
  private transitionOverlay: TransitionOverlay | null = null;
  private tutorialOverlay: TutorialOverlay | null = null;
  private resultsModal: ResultsModal | null = null;
  private evaluationGeneration = 0;
  private checkingEvaluation = false;

  private async checkCompletedReports(): Promise<void> {
    if (
      this.checkingEvaluation ||
      this.sessionManager.getState() !== 'completed'
    )
      return;
    const generation = this.evaluationGeneration;
    this.checkingEvaluation = true;
    this.resultsModal?.setCheckingEvaluation(true);
    try {
      const provider = await completedSessionProvider();
      if (generation !== this.evaluationGeneration) return;
      const summary =
        provider === null
          ? this.sessionManager.getFinalSummary()
          : await this.sessionManager.evaluateCompletedSession(provider);
      if (generation === this.evaluationGeneration && summary !== null)
        this.resultsModal?.open(summary);
    } finally {
      if (generation === this.evaluationGeneration) {
        this.checkingEvaluation = false;
        this.resultsModal?.setCheckingEvaluation(false);
      }
    }
  }
  private confirmModal: ConfirmModal | null = null;
  private debugOverlay: DebugOverlay | null = null;

  private occludables: OccludableEntry[] = [];
  private occlusionTargets: OcclusionTarget[] = [];
  private facing: FacingDirection = 's';
  private simulationPaused = false;
  private latestOverrides: AnomalyVisualOverrides | undefined = undefined;
  private lastDeductionStatus: string | null = null;
  private tutorialDistanceMoved = 0;
  private returnToResultsAfterLog = false;

  private inRangeSet = new Set<string>();
  private selectedTargetId: string | null = null;
  private activeActionLabel: string | null = null;

  private inspectionZoom: number | null = null;
  private currentZoom = 1;
  private activeFraming: CameraFraming | null = null;
  private cameraMode: CameraMode = 'overview';

  private debugKeyF3: Phaser.Input.Keyboard.Key | null = null;
  private debugKeyBackquote: Phaser.Input.Keyboard.Key | null = null;
  private touchToggleKey: Phaser.Input.Keyboard.Key | null = null;
  private resetKeyF9: Phaser.Input.Keyboard.Key | null = null;
  private zoomInKeys: Phaser.Input.Keyboard.Key[] = [];
  private zoomOutKeys: Phaser.Input.Keyboard.Key[] = [];
  private zoomResetKeys: Phaser.Input.Keyboard.Key[] = [];

  private onResizeHandler: ((gameSize: Phaser.Structs.Size) => void) | null =
    null;
  private onWheelHandler:
    | ((
        pointer: Phaser.Input.Pointer,
        currentlyOver: Phaser.GameObjects.GameObject[],
        deltaX: number,
        deltaY: number
      ) => void)
    | null = null;
  private onWorldPointerDownHandler:
    | ((
        pointer: Phaser.Input.Pointer,
        currentlyOver: Phaser.GameObjects.GameObject[]
      ) => void)
    | null = null;
  private onVisibilityChangeHandler: (() => void) | null = null;
  private onWindowBlurHandler: (() => void) | null = null;
  private onShutdownHandler: (() => void) | null = null;

  constructor() {
    super('BedroomScene');
  }

  create(): void {
    this.physicalRoom = this.room;
    this.physicalSignature = '';
    this.previousMotionGround = null;
    installSharpText(this);
    const validation = validateRoomDefinition(this.room);
    if (!validation.valid) {
      console.error('Invalid room definition:', validation.errors);
    }

    this.eventBus = new TypedEventBus<GameplayEventMap>();
    this.stateStore = new SessionObjectStateStore(this.room);
    this.investigationLog = new InvestigationLog(DEFAULT_CLOCK_START_SECONDS);
    this.anomalyEngine = new AnomalyEngine(this.room, DEFAULT_ANOMALY_REGISTRY);
    this.anomalyEngine.loadScenario(SCENARIO_NORMAL);
    this.tutorialController = new TutorialController();
    this.soundService = new SoundCueService(this.eventBus);
    this.blockingObstacles = buildBlockingObstacles(this.room);
    this.inRangeSet.clear();
    this.selectedTargetId = null;
    this.activeActionLabel = null;
    this.facing = 's';
    this.simulationPaused = false;
    this.lastDeductionStatus = null;
    this.tutorialDistanceMoved = 0;
    this.returnToResultsAfterLog = false;

    const { floorBounds } = this.room.dimensions;
    this.cameras.main.setBackgroundColor(PALETTE.background);

    this.uiCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height);
    this.uiCamera.setScroll(0, 0);

    // 1. Render room shell and stateful furniture objects
    const builtRoom = renderRoomEnvironment(this, this.room, this.stateStore);
    this.renderedObjectsById = new Map(builtRoom.objectsById);

    // 2. Authoritative Arcade Physics world bounds & static furniture footprints
    this.physics.world.setBounds(
      floorBounds.x,
      floorBounds.y,
      floorBounds.width,
      floorBounds.height
    );

    this.staticZonesById.clear();
    const staticBodies: Phaser.GameObjects.Zone[] = [];
    for (const def of this.room.objects) {
      const footprintRect = resolveFootprintWorldRect(def);
      if (footprintRect === null) continue;

      const colliderZone = this.add.zone(
        footprintRect.x + footprintRect.width / 2,
        footprintRect.y + footprintRect.height / 2,
        footprintRect.width,
        footprintRect.height
      );
      this.physics.add.existing(colliderZone, true);
      if (colliderZone.body instanceof Phaser.Physics.Arcade.StaticBody) {
        colliderZone.body.setSize(
          footprintRect.width,
          footprintRect.height,
          true
        );
        colliderZone.body.updateFromGameObject();
      }
      this.staticZonesById.set(def.id, colliderZone);
      staticBodies.push(colliderZone);
    }

    // 3. Player physics footprint + decoupled humanoid visual + mirror reflection
    const spawn = this.room.playerSpawn;
    this.playerCollider = this.add.zone(
      spawn.x,
      spawn.y - PLAYER_FOOTPRINT.height / 2,
      PLAYER_FOOTPRINT.width,
      PLAYER_FOOTPRINT.height
    );
    this.physics.add.existing(this.playerCollider, false);

    if (this.playerCollider.body instanceof Phaser.Physics.Arcade.Body) {
      this.playerBody = this.playerCollider.body;
      this.playerBody.setAllowGravity(false);
      this.playerBody.setCollideWorldBounds(true);
      this.playerBody.setSize(
        PLAYER_FOOTPRINT.width,
        PLAYER_FOOTPRINT.height,
        true
      );
      this.playerBody.setImmovable(false);
    }

    for (const staticBody of staticBodies) {
      if (this.playerCollider !== null) {
        this.physics.add.collider(this.playerCollider, staticBody);
      }
    }

    this.characterVisual = createCharacterVisual(this, spawn.x, spawn.y);
    this.mirrorReflection = new MirrorReflectionRenderer(
      this,
      BEDROOM_MIRROR_CONFIG,
      {
        room: this.room,
        getState: (id) => this.stateStore.getState(id),
      }
    );

    // 4. Occlusion registry for tall furniture
    this.occludables = [];
    this.occlusionTargets = [];
    for (const rendered of builtRoom.objects) {
      const occ = rendered.definition.occlusion;
      if (occ !== null && occ.enabled) {
        const target: OcclusionTarget = {
          id: rendered.definition.id,
          groundX: rendered.definition.groundPosition.x,
          groundY: rendered.definition.groundPosition.y,
          config: occ,
        };
        this.occlusionTargets.push(target);
        this.occludables.push({
          target,
          rendered,
          alpha: 1,
        });
      }
    }

    // 5. Screen-space UI, controls & investigation overlays
    this.virtualControls = new VirtualControlsOverlay(this);
    this.virtualControls.setOnAction(() => {
      if (this.selectedTargetId !== null) {
        this.performPrimaryInteraction(this.selectedTargetId);
      }
    });
    this.virtualControls.setOnReport(() => {
      if (this.canRecordDeductionNow()) {
        this.openReportModal(this.selectedTargetId ?? undefined);
      }
    });

    this.inputController = new PlayerInputController(
      this,
      this.virtualControls
    );

    this.hudOverlay = new HudOverlay(this, {
      onReport: () => {
        if (this.canRecordDeductionNow()) {
          this.openReportModal(this.selectedTargetId ?? undefined);
        }
      },
      onSubmitAction: () => this.handleHudSubmitAction(),
      onMenu: () => this.requestReturnToMenu(),
    });

    this.zoomControls = new ZoomControlsOverlay(this, {
      onZoomIn: () => this.stepZoom('in'),
      onZoomOut: () => this.stepZoom('out'),
      onReset: () => this.resetToOverview(),
    });

    this.interactionPrompt = new InteractionPromptOverlay(this, {
      onPrimary: () => {
        if (this.selectedTargetId !== null) {
          this.performPrimaryInteraction(this.selectedTargetId);
        }
      },
      onReport: () => {
        if (this.selectedTargetId !== null && this.canRecordDeductionNow()) {
          this.openReportModal(this.selectedTargetId);
        }
      },
      onReadNote: () => {
        if (this.selectedTargetId === 'bed') {
          this.performObjectActionById('bed', 'inspect_note');
        }
      },
    });

    this.inspectionModal = new InspectionModal(this, {
      onPerformAction: (objectId, actionId) => {
        this.performObjectActionById(objectId, actionId);
      },
      onReportObservation: (objectId) => {
        this.recordPlayerReport(objectId);
      },
      onOpenDeductionReport: (objectId) => {
        if (this.canRecordDeductionNow()) {
          this.openReportModal(objectId);
        }
      },
      onClose: () => {
        this.closeActiveInspection();
      },
    });

    this.observationLogOverlay = new ObservationLogOverlay(this, {
      onToggle: () => this.toggleNotebookOverlay(),
      onRemoveRecord: (recordId) => {
        this.investigationLog.removeRecord(recordId);
        this.observationLogOverlay?.updateRecords(
          this.investigationLog.getRecords()
        );
      },
      onOpenReport: () => {
        if (!this.canRecordDeductionNow()) return;
        this.closeNotebookOverlay();
        this.openReportModal('notebook');
      },
      onClose: () => this.closeNotebookOverlay(),
    });

    this.reportModal = new ReportModal(this, {
      onSubmit: (submission, editingDraftId) =>
        this.handleReportModalSubmit(submission, editingDraftId),
      onOpenReview: () => {
        this.closeReportModal();
        this.openSubmitRealityModal();
      },
      onClose: () => this.closeReportModal(),
    });

    this.submitRealityModal = new SubmitRealityModal(this, {
      onEditDraft: (draft) => {
        this.closeSubmitRealityModal();
        this.openReportModal(draft.objectId, draft);
      },
      onRemoveDraft: (draftId) => {
        const res = this.sessionManager.removeDraftDeduction(draftId);
        if (res.ok) {
          this.investigationLog.removeByDraftId(draftId);
          this.observationLogOverlay?.updateRecords(
            this.investigationLog.getRecords()
          );
          this.refreshSubmitModal();
          this.syncSessionHud();
        }
      },
      onToggleStable: (declared, clearDrafts) => {
        const existingDrafts = this.sessionManager.getDraftsForCurrentReality();
        const res = this.sessionManager.setStableDeclaration(
          declared,
          clearDrafts
        );
        if (res.ok) {
          if (declared && clearDrafts) {
            for (const d of existingDrafts) {
              this.investigationLog.removeByDraftId(d.id);
            }
            this.observationLogOverlay?.updateRecords(
              this.investigationLog.getRecords()
            );
          }
          this.refreshSubmitModal();
          this.syncSessionHud();
        }
      },
      onOpenAddDeduction: () => {
        this.closeSubmitRealityModal();
        this.openReportModal(this.selectedTargetId ?? undefined);
      },
      onConfirmSubmit: () => this.confirmSubmitCurrentReality(),
      onClose: () => this.closeSubmitRealityModal(),
    });

    this.transitionOverlay = new TransitionOverlay(this);

    this.tutorialOverlay = new TutorialOverlay(this, () => {
      this.tutorialController.stop();
      this.tutorialOverlay?.setStep(null, false);
      this.startSessionManifest(createRandomStandardSession());
    });

    this.resultsModal = new ResultsModal(this, {
      onRetryEvaluation: () => {
        void this.checkCompletedReports();
      },
      onReviewLog: () => {
        this.returnToResultsAfterLog = true;
        this.resultsModal?.close();
        this.observationLogOverlay?.setOpen(
          true,
          this.investigationLog.getRecords()
        );
      },
      onPlayPractice: () => {
        this.resultsModal?.close();
        this.returnToReadyMenu('practice');
      },
      onMainMenu: () => {
        this.resultsModal?.close();
        this.returnToReadyMenu('home');
      },
    });

    this.confirmModal = new ConfirmModal(this, {
      onConfirm: () => {
        this.confirmModal?.close();
        this.sessionManager.abandonSession();
        const summary = this.sessionManager.getFinalSummary();
        if (summary !== null && summary.realitiesCompleted > 0) {
          this.resultsModal?.open(summary);
          this.syncSessionHud();
        } else {
          this.returnToReadyMenu('home');
        }
      },
      onCancel: () => {
        this.confirmModal?.close();
      },
    });

    this.startMenuOverlay = new StartMenuOverlay(this, {
      onStartSession: (manifest) => this.startSessionManifest(manifest),
      onStartTutorial: () => this.startSessionManifest(SESSION_TUTORIAL),
      onToggleReducedMotion: (reduced) =>
        this.transitionOverlay?.setReducedMotion(reduced),
    });

    this.debugOverlay = new DebugOverlay(this, this.room, builtRoom.objects, {
      onResetInvestigation: () => this.resetPracticeScenario(),
      onLoadNormal: () => this.loadPracticeScenario(SCENARIO_NORMAL),
      onLoadShowcase: () => this.loadPracticeScenario(SCENARIO_SHOWCASE_THREE),
      onLoadTimeInfection: () =>
        this.loadPracticeScenario(SCENARIO_TIME_INFECTION),
      onLoadSingleAnomaly: (anomalyId) =>
        this.loadPracticeScenario(
          createSingleAnomalyScenario(anomalyId, DEFAULT_ANOMALY_REGISTRY)
        ),
    });

    // Wire InvestigationSessionManager lifecycle callbacks
    this.sessionManager = new InvestigationSessionManager(
      SESSION_STANDARD_THREE,
      DEFAULT_ANOMALY_REGISTRY,
      {
        onLoadScenario: (scenario, phase) =>
          this.applyScenarioForPhase(scenario, phase),
        onStateChanged: (previousState, nextState) => {
          this.eventBus.emit('sessionStateChanged', {
            previousState,
            nextState,
            realityIndex: this.sessionManager.getSnapshot().currentRealityIndex,
          });
          this.syncSessionHud();
        },
        onTransitionStarted: (fromIdx, toIdx) => {
          this.closeAllGameplayModals();
          this.inputController?.resetAll();
          if (fromIdx < 0) {
            // Clear any Look around preparation records/evidence before Reality 01 begins
            this.investigationLog.clear();
            this.observationLogOverlay?.updateRecords(
              this.investigationLog.getRecords()
            );
          }
          const title =
            fromIdx < 0 ? 'Investigation beginning.' : 'Reality has shifted.';
          const subtitle = `Entering Reality 0${toIdx + 1}`;
          this.transitionOverlay?.start(title, subtitle);
          this.eventBus.emit('realityTransitionStarted', {
            fromRealityIndex: fromIdx,
            toRealityIndex: toIdx,
          });
          this.syncSessionHud();
        },
        onTransitionCompleted: (realityIdx) => {
          this.transitionOverlay?.finish();
          this.eventBus.emit('realityTransitionCompleted', {
            realityIndex: realityIdx,
          });
          this.syncSessionHud();
        },
        onSessionCompleted: (summary) => {
          this.closeAllGameplayModals();
          this.transitionOverlay?.finish();
          this.tutorialController.stop();
          this.tutorialOverlay?.setStep(null, false);
          this.eventBus.emit('sessionCompleted', {
            sessionId: summary.sessionId,
            realitiesCompleted: summary.realitiesCompleted,
            accuracyPercent: summary.accuracyPercent,
          });

          if (summary.mode === 'tutorial') {
            this.returnToReadyMenu('home');
          } else {
            this.resultsModal?.open(summary);
            if (summary.mode === 'standard') void this.checkCompletedReports();
          }
          this.syncSessionHud();
        },
      }
    );

    // Partition world vs UI objects cleanly across the two cameras
    const worldObjects: Phaser.GameObjects.GameObject[] = [
      builtRoom.shellImage,
      this.characterVisual.container,
      this.characterVisual.shadow,
      this.mirrorReflection.worldObject,
      ...this.interactionPrompt.worldObjects,
      ...this.debugOverlay.worldObjects,
    ];
    for (const obj of builtRoom.objects) {
      worldObjects.push(obj.visual);
      if (obj.shadow !== null) {
        worldObjects.push(obj.shadow);
      }
      for (const extra of obj.extraWorldObjects) {
        worldObjects.push(extra);
      }
    }

    const uiObjects: Phaser.GameObjects.GameObject[] = [
      ...this.hudOverlay.objects,
      ...this.zoomControls.objects,
      ...this.interactionPrompt.uiObjects,
      ...this.virtualControls.objects,
      ...this.tutorialOverlay.objects,
      ...this.inspectionModal.objects,
      ...this.observationLogOverlay.objects,
      ...this.reportModal.objects,
      ...this.submitRealityModal.objects,
      ...this.resultsModal.objects,
      ...this.confirmModal.objects,
      ...this.startMenuOverlay.objects,
      ...this.transitionOverlay.objects,
      ...this.debugOverlay.uiObjects,
    ];

    this.uiCamera.ignore(worldObjects);
    this.cameras.main.ignore(uiObjects);

    // Hotkeys
    const keyboard = this.input.keyboard;
    if (keyboard !== null) {
      if (DEV_CONTROLS_ENABLED) {
        this.debugKeyF3 = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F3);
        this.debugKeyBackquote = keyboard.addKey(
          Phaser.Input.Keyboard.KeyCodes.BACKTICK
        );
        this.resetKeyF9 = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F9);
      }
      this.touchToggleKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.T);

      this.zoomInKeys = [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.PLUS),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.NUMPAD_ADD),
      ];
      this.zoomOutKeys = [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.MINUS),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.NUMPAD_SUBTRACT),
      ];
      this.zoomResetKeys = [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ZERO),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.NUMPAD_ZERO),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      ];
    }

    // Desktop mouse-wheel inspection zoom
    this.onWheelHandler = (
      _pointer: Phaser.Input.Pointer,
      _currentlyOver: Phaser.GameObjects.GameObject[],
      _deltaX: number,
      deltaY: number
    ) => {
      if (this.isOverlayBlockingWorld()) return;
      if (deltaY < 0) {
        this.stepZoom('in');
      } else if (deltaY > 0) {
        this.stepZoom('out');
      }
    };
    this.input.on('wheel', this.onWheelHandler);

    // Direct click/tap selection & interaction on nearby objects
    this.onWorldPointerDownHandler = (
      pointer: Phaser.Input.Pointer,
      currentlyOver: Phaser.GameObjects.GameObject[]
    ) => {
      if (currentlyOver.length > 0) return;
      if (this.isOverlayBlockingWorld()) return;
      if (this.playerBody === null) return;

      if (
        this.virtualControls !== null &&
        this.virtualControls.isVisible() &&
        pointer.x < this.scale.width * 0.34 &&
        pointer.y > this.scale.height * 0.52
      ) {
        return;
      }

      const mainCam = this.cameras.main;
      const worldX =
        (pointer.x - mainCam.width / 2) / mainCam.zoom +
        mainCam.scrollX +
        mainCam.width / 2;
      const worldY =
        (pointer.y - mainCam.height / 2) / mainCam.zoom +
        mainCam.scrollY +
        mainCam.height / 2;

      const playerGround = {
        x: this.playerBody.center.x,
        y: this.playerBody.bottom,
      };
      const clickedObj = findClickableObjectInRange(
        this.physicalRoom,
        { x: worldX, y: worldY },
        playerGround,
        this.blockingObstacles
      );
      if (clickedObj !== null) {
        this.setSelectedTarget(clickedObj.id);
        this.performPrimaryInteraction(clickedObj.id);
      }
    };
    this.input.on('pointerdown', this.onWorldPointerDownHandler);

    // Suspend investigation simulation when browser tab / WebView hides
    this.onVisibilityChangeHandler = () => {
      if (typeof document !== 'undefined') {
        this.simulationPaused = document.hidden;
        this.sessionManager.setPaused(document.hidden);
        if (document.hidden) {
          this.inputController?.resetAll();
        }
      }
    };
    this.onWindowBlurHandler = () => {
      this.inputController?.resetAll();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'visibilitychange',
        this.onVisibilityChangeHandler
      );
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', this.onWindowBlurHandler);
    }

    // Boot cleanly into the player-facing Start Menu
    this.returnToReadyMenu('home');
    this.applyResponsiveLayout(this.scale.width, this.scale.height, true);

    this.onResizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.applyResponsiveLayout(gameSize.width, gameSize.height, true);
    };
    this.scale.on('resize', this.onResizeHandler);

    this.onShutdownHandler = () => this.cleanup();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdownHandler);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.onShutdownHandler);
  }

  override update(_time: number, delta: number): void {
    if (this.simulationPaused) {
      return;
    }

    // Clamp delta to prevent large time jumps after focus return
    const dt = Math.min(delta / 1000, 0.05);

    const typingBlocked =
      isTextInputFocused() || (this.reportModal?.isOpen() ?? false);

    if (DEV_CONTROLS_ENABLED && !typingBlocked) {
      if (
        (this.debugKeyF3 !== null &&
          Phaser.Input.Keyboard.JustDown(this.debugKeyF3)) ||
        (this.debugKeyBackquote !== null &&
          Phaser.Input.Keyboard.JustDown(this.debugKeyBackquote))
      ) {
        this.debugOverlay?.toggle(this.room, this.occlusionTargets);
      }

      if (
        this.resetKeyF9 !== null &&
        Phaser.Input.Keyboard.JustDown(this.resetKeyF9) &&
        this.sessionManager.getManifest().allowDeveloperControls
      ) {
        this.resetPracticeScenario();
        return;
      }
    }

    if (
      !typingBlocked &&
      this.touchToggleKey !== null &&
      Phaser.Input.Keyboard.JustDown(this.touchToggleKey)
    ) {
      this.virtualControls?.toggleForceVisible();
      this.applyResponsiveLayout(this.scale.width, this.scale.height, true);
    }

    const writingReport = this.reportModal?.isOpen() ?? false;
    this.tweens.timeScale = writingReport ? 0 : 1;
    this.sessionManager.setReportWriting(writingReport);
    const snapBefore = this.sessionManager.getSnapshot();
    const explorationFrozen = this.sessionManager.isExplorationFrozen();

    if (this.inputController !== null && snapBefore.state !== 'ready') {
      if (!typingBlocked && this.inputController.consumeEscapePressed()) {
        if (this.confirmModal?.isOpen()) {
          this.confirmModal.close();
        } else if (this.reportModal?.isOpen()) {
          this.closeReportModal();
        } else if (this.submitRealityModal?.isOpen()) {
          this.closeSubmitRealityModal();
        } else if (this.inspectionModal?.isOpen()) {
          this.closeActiveInspection();
        } else if (this.observationLogOverlay?.isOpen()) {
          this.closeNotebookOverlay();
        }
      }

      if (
        !typingBlocked &&
        !explorationFrozen &&
        this.inputController.consumeNotebookPressed() &&
        !this.isAnyModalExceptNotebookOpen()
      ) {
        this.toggleNotebookOverlay();
      }
    }

    const overlayActive = this.isOverlayBlockingWorld() || explorationFrozen;

    if (!overlayActive && !typingBlocked) {
      if (this.zoomInKeys.some((k) => Phaser.Input.Keyboard.JustDown(k))) {
        this.stepZoom('in');
      } else if (
        this.zoomOutKeys.some((k) => Phaser.Input.Keyboard.JustDown(k))
      ) {
        this.stepZoom('out');
      } else if (
        this.zoomResetKeys.some((k) => Phaser.Input.Keyboard.JustDown(k))
      ) {
        this.resetToOverview();
      }
    }

    if (!explorationFrozen) this.stepCameraTransition(dt);

    if (
      this.playerBody === null ||
      this.inputController === null ||
      this.characterVisual === null
    ) {
      return;
    }

    // 1. Movement (halted when modal, finalisation lock, or transition freezes world)
    let stepVx = 0;
    let stepVy = 0;

    if (
      overlayActive ||
      snapBefore.state === 'reality_transition' ||
      explorationFrozen
    ) {
      this.playerBody.setVelocity(0, 0);
    } else {
      const input = this.inputController.readMovementInput();
      const step = stepMovementVelocity(
        this.playerBody.velocity.x,
        this.playerBody.velocity.y,
        input,
        this.facing,
        dt,
        DEFAULT_MOVEMENT_CONFIG
      );
      this.facing = step.facing;
      this.playerBody.setVelocity(step.vx, step.vy);
      stepVx = step.vx;
      stepVy = step.vy;
    }

    let groundX = this.playerBody.center.x;
    let groundY = this.playerBody.bottom;
    const motion = measureGroundMotion(
      this.previousMotionGround,
      { x: groundX, y: groundY },
      dt,
      DEFAULT_MOVEMENT_CONFIG.maxSpeed
    );
    this.previousMotionGround = { x: groundX, y: groundY };
    let isMoving = !overlayActive && !explorationFrozen && motion.isMoving;
    if (isMoving && this.tutorialController.isActive()) {
      this.tutorialDistanceMoved += motion.distance;
      this.tutorialController.onPlayerMoved(this.tutorialDistanceMoved);
    }

    this.characterVisual.update(
      groundX,
      groundY,
      this.facing,
      isMoving,
      explorationFrozen ? 0 : dt
    );

    // 2. Step AnomalyEngine (frozen once exploration ends into finalizing_deductions)
    const lampState = this.stateStore.getState('lamp');
    const wardrobeState = this.stateStore.getState('wardrobe');
    const doorState = this.stateStore.getState('door');
    const bedState = this.stateStore.getState('bed');
    const tvState = this.stateStore.getState('television');
    const windowState = this.stateStore.getState('window');

    let overrides: AnomalyVisualOverrides | undefined;
    if (
      snapBefore.state !== 'ready' &&
      snapBefore.state !== 'completed' &&
      snapBefore.state !== 'abandoned' &&
      snapBefore.state !== 'reality_transition' &&
      !explorationFrozen
    ) {
      overrides = this.anomalyEngine.update({
        dt,
        playerGround: { x: groundX, y: groundY },
        playerFacing: this.facing,
        playerIsMoving: isMoving,
        activeInspectionObjectId:
          this.inspectionModal?.getActiveObjectId() ?? null,
        lampIsOn: lampState.isOn,
        wardrobeIsOpen: wardrobeState.isOpen,
        doorIsOpen: doorState.isOpen,
        pillowLifted: bedState.pillowLifted,
        tvIsOn: tvState.isOn,
        tvChannel: tvState.channel,
        windowCurtainsOpen: windowState.curtainsOpen,
      });
      this.latestOverrides = overrides;

      // Apply pending A12 Time Infection / A35 Returning Pillow reverts (origin = 'anomaly', non-recursive)
      for (const revert of this.anomalyEngine.consumePendingReverts()) {
        const prevState = this.stateStore.getState(revert.objectId);
        const nextState = {
          ...prevState,
          ...(revert.targetIsOn !== undefined
            ? { isOn: revert.targetIsOn }
            : {}),
          ...(revert.targetIsOpen !== undefined
            ? { isOpen: revert.targetIsOpen }
            : {}),
          ...(revert.targetPillowLifted !== undefined
            ? { pillowLifted: revert.targetPillowLifted }
            : {}),
        };
        this.stateStore.setState(revert.objectId, nextState);
        const rendered = this.renderedObjectsById.get(revert.objectId);
        rendered?.applyRuntimeState(nextState, true, overrides);

        const def = this.room.objects.find((o) => o.id === revert.objectId);
        if (def !== undefined) {
          this.eventBus.emit('objectStateChanged', {
            objectId: revert.objectId,
            kind: def.kind,
            previousState: prevState,
            nextState,
            origin: 'anomaly',
          });
        }
        if (this.selectedTargetId === revert.objectId) {
          this.setSelectedTarget(this.selectedTargetId);
        }
      }

      // Apply pending A10 chair relocation cleanly across visual, shadow, static collider & occlusion
      const chairMove = this.anomalyEngine.consumePendingChairRelocation();
      if (chairMove !== null) {
        this.relocateChair(chairMove);
      }

      // Apply pending A11 fictional notebook entry associated with current reality
      const fictionalNote = this.anomalyEngine.consumePendingFictionalNote();
      if (fictionalNote !== null) {
        const currentRealityNum = this.getCurrentRecordRealityNumber();
        this.investigationLog.addRecord({
          objectId: 'notebook',
          objectLabel: 'Unknown',
          actionPerformed: fictionalNote,
          stateSummary: fictionalNote,
          timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
          clockTotalSeconds: this.anomalyEngine.getEffectiveClockSeconds(),
          kind: 'fictional',
          verified: false,
          realityNumber: currentRealityNum,
          phaseLabel: this.getCurrentRecordPhaseLabel(),
        });
        this.observationLogOverlay?.updateRecords(
          this.investigationLog.getRecords()
        );
      }
      // Apply pending A46–A48 fictional notebook entries / date mutations
      const fictionalActions =
        this.anomalyEngine.consumePendingFictionalLogActions();
      if (fictionalActions.length > 0) {
        const currentRealityNum = this.getCurrentRecordRealityNumber();
        const currentPhaseLabel = this.getCurrentRecordPhaseLabel();
        for (const fa of fictionalActions) {
          if (fa.mode === 'add') {
            this.investigationLog.addRecord({
              objectId: 'notebook',
              objectLabel: fa.objectLabel,
              actionPerformed: fa.text,
              stateSummary: fa.text,
              timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
              clockTotalSeconds: this.anomalyEngine.getEffectiveClockSeconds(),
              ...(fa.clockFormattedOverride !== undefined
                ? { clockFormattedOverride: fa.clockFormattedOverride }
                : {}),
              kind: 'fictional',
              verified: false,
              anomalyTag: fa.anomalyId,
              realityNumber: currentRealityNum,
              phaseLabel: currentPhaseLabel,
            });
          } else if (fa.clockFormattedOverride !== undefined) {
            this.investigationLog.updateFictionalRecord(
              fa.anomalyId,
              fa.clockFormattedOverride,
              fa.text
            );
          }
        }
        this.observationLogOverlay?.updateRecords(
          this.investigationLog.getRecords()
        );
      }
    }

    // 3. Step InvestigationSessionManager timer & transitions AFTER AnomalyEngine snapshots update
    const beforeSubmissionLockIdx = snapBefore.currentRealityIndex;
    this.sessionManager.tick(dt, this.anomalyEngine);
    const snapAfter = this.sessionManager.getSnapshot();

    if (
      snapAfter.state === 'finalizing_deductions' &&
      snapBefore.state !== 'finalizing_deductions'
    ) {
      this.inputController?.resetAll();
      this.inspectionModal?.close();
      this.observationLogOverlay?.setOpen(
        false,
        this.investigationLog.getRecords()
      );
      this.setSelectedTarget(null);
      if (!(this.reportModal?.isOpen() ?? false)) {
        this.openSubmitRealityModal();
      }
    }

    if (
      snapAfter.state === 'reality_transition' &&
      snapBefore.state !== 'reality_transition'
    ) {
      // Reality timed out or finished orientation -> lock any records from that reality
      if (
        snapBefore.state === 'investigating' ||
        snapBefore.state === 'reviewing_deductions' ||
        snapBefore.state === 'finalizing_deductions'
      ) {
        this.investigationLog.lockRealityRecords(beforeSubmissionLockIdx + 1);
        this.observationLogOverlay?.updateRecords(
          this.investigationLog.getRecords()
        );
      }
    }

    if (snapAfter.state === 'reality_transition') {
      const duration = Math.max(
        this.sessionManager.getManifest().transitionDurationSeconds,
        0.01
      );
      this.transitionOverlay?.updateProgress(
        snapAfter.transitionRemainingSeconds / duration
      );
    }

    // Update live HUD countdown, finalizing notice in open report input, and review modal countdown
    this.syncSessionHud(snapAfter);
    if (this.reportModal?.isOpen()) {
      this.reportModal.setPhaseNotice(
        snapAfter.state === 'finalizing_deductions'
          ? `Exploration locked — finalise note (${Math.max(0, Math.ceil(snapAfter.finalizingRemainingSeconds))}s)`
          : 'Investigation time is paused'
      );
    }
    if (this.submitRealityModal?.isOpen()) {
      this.submitRealityModal.updateTimer(
        snapAfter.state === 'finalizing_deductions'
          ? snapAfter.finalizingRemainingSeconds
          : snapAfter.realityRemainingSeconds
      );
    }

    // Update contextual tutorial step banner
    if (this.tutorialController.isActive()) {
      this.tutorialOverlay?.setStep(
        this.tutorialController.getCurrentStep(),
        this.virtualControls?.isTouchModeEnabled() ?? false
      );
    } else {
      this.tutorialOverlay?.setStep(null, false);
    }

    if (!explorationFrozen && this.syncPhysicalRoom(overrides)) {
      groundX = this.playerBody.center.x;
      groundY = this.playerBody.bottom;
      isMoving = false;
    }

    // 4. Update clock & dynamic object visuals (frozen once exploration locks)
    const clock = computeClockReading(
      this.anomalyEngine.getEffectiveClockSeconds(),
      0
    );
    if (!this.sessionManager.isExplorationFrozen()) {
      for (const rendered of this.renderedObjectsById.values()) {
        rendered.updateDynamicVisuals(
          clock,
          this.anomalyEngine.getElapsedSeconds(),
          overrides
        );
      }
    }

    // 5. Live mirror reflection update (frozen once exploration locks)
    const reflectionState = !this.sessionManager.isExplorationFrozen()
      ? (this.mirrorReflection?.update(
          { x: groundX, y: groundY },
          this.facing,
          isMoving,
          dt,
          overrides?.reflectionOverride,
          overrides,
          this.characterVisual.pose
        ) ?? null)
      : (this.mirrorReflection?.getLatestState() ?? null);

    if (this.inspectionModal?.isOpen() && reflectionState !== null) {
      this.inspectionModal.setMirrorSurfaces(
        this.mirrorReflection?.getRoomSurfaces() ?? []
      );
      this.inspectionModal.updateLive(clock, reflectionState, dt, overrides);
    }

    // 6. Smooth furniture occlusion
    const occludedIds: string[] = [];
    for (const entry of this.occludables) {
      const occluded = isCharacterOccludedBy(
        { x: groundX, y: groundY },
        PLAYER_VISUAL_SIZE,
        entry.target
      );
      if (occluded) {
        occludedIds.push(entry.target.id);
      }
      entry.alpha = stepOcclusionAlpha(
        entry.alpha,
        occluded,
        entry.target.config.fadedAlpha,
        dt
      );
      entry.rendered.setVisualAlpha(entry.alpha);
    }

    // 7. Proximity-based interaction target selection & input intents
    if (!overlayActive && this.canInteractInCurrentState(snapAfter.state)) {
      const evaluation = evaluateNearbyInteractions(
        this.physicalRoom,
        { x: groundX, y: groundY },
        this.facing,
        this.selectedTargetId,
        this.blockingObstacles
      );

      this.syncRangeEvents(evaluation.inRangeIds);
      this.setSelectedTarget(evaluation.selected?.object.id ?? null);

      if (
        this.inputController.consumeInteractPressed() &&
        this.selectedTargetId !== null
      ) {
        this.performPrimaryInteraction(this.selectedTargetId);
      } else if (
        this.inputController.consumeReportPressed() &&
        this.canRecordDeductionNow() &&
        this.selectedTargetId !== null
      ) {
        this.openReportModal(this.selectedTargetId);
      } else if (
        this.inputController.consumeReadNotePressed() &&
        this.selectedTargetId === 'bed' &&
        bedState.pillowLifted
      ) {
        this.performObjectActionById('bed', 'inspect_note');
      }
    } else {
      this.setSelectedTarget(null);
      this.inputController.consumeInteractPressed();
      this.inputController.consumeReportPressed();
      this.inputController.consumeReadNotePressed();
    }

    const selectedDef =
      this.selectedTargetId !== null
        ? (this.room.objects.find((o) => o.id === this.selectedTargetId) ??
          null)
        : null;

    const showReadNoteChip =
      selectedDef?.id === 'bed' &&
      bedState.pillowLifted &&
      Boolean(overrides?.pillowNote?.visible);

    this.interactionPrompt?.update(
      selectedDef,
      this.activeActionLabel,
      this.cameras.main,
      this.scale.width,
      this.scale.height,
      this.virtualControls?.isTouchModeEnabled() ?? false,
      showReadNoteChip,
      getDisplayDensity(this)
    );

    // 8. Optional development debug overlay
    if (this.debugOverlay !== null && this.debugOverlay.isEnabled()) {
      const scenario = this.anomalyEngine.getScenario();
      const manifest = this.sessionManager.getManifest();
      this.debugOverlay.update(this.room, this.occlusionTargets, {
        fps: this.game.loop.actualFps,
        playerX: groundX,
        playerY: groundY,
        vx: stepVx,
        vy: stepVy,
        facing: this.facing,
        playerDepth: this.characterVisual.container.depth,
        playerFootprint: {
          x: this.playerBody.x,
          y: this.playerBody.y,
          width: this.playerBody.width,
          height: this.playerBody.height,
        },
        occludedIds,
        cameraZoom: this.cameras.main.zoom,
        followActive: this.cameraMode === 'inspection',
        virtualControlsVisible: this.virtualControls?.isVisible() ?? false,
        targetId: this.selectedTargetId,
        clockFormatted: clock.formatted,
        scenarioLabel: scenario.label,
        scenarioSeed: scenario.seed,
        sessionMode: manifest.mode,
        sessionState: snapAfter.state,
        allowScenarioSwitching: manifest.allowDeveloperControls,
        anomalies: this.anomalyEngine.getSnapshots(),
        lastDeductionStatus: this.lastDeductionStatus,
      });
    }
  }

  private startSessionManifest(manifest: SessionManifest): void {
    this.evaluationGeneration += 1;
    this.checkingEvaluation = false;
    this.resultsModal?.setCheckingEvaluation(false);
    const check = validateSessionManifest(
      manifest,
      this.room,
      DEFAULT_ANOMALY_REGISTRY
    );
    if (!check.valid) {
      console.error('Invalid session manifest:', check.errors);
      return;
    }

    this.closeAllGameplayModals();
    this.startMenuOverlay?.setVisible(false);
    this.resultsModal?.close();
    this.confirmModal?.close();
    this.transitionOverlay?.finish();
    this.investigationLog.clear();
    this.observationLogOverlay?.updateRecords([]);
    this.lastDeductionStatus = null;
    this.returnToResultsAfterLog = false;
    this.tutorialDistanceMoved = 0;

    if (manifest.mode === 'tutorial') {
      this.tutorialController.start();
    } else {
      this.tutorialController.stop();
    }

    // Place player cleanly at spawn when beginning a fresh session
    this.resetPlayerToPosition(this.room.playerSpawn);
    this.sessionManager.startSession(manifest);
    this.syncSessionHud();
  }

  private returnToReadyMenu(page: 'home' | 'how-to-play' | 'practice'): void {
    this.evaluationGeneration += 1;
    this.checkingEvaluation = false;
    this.resultsModal?.setCheckingEvaluation(false);
    this.closeAllGameplayModals();
    this.resultsModal?.close();
    this.confirmModal?.close();
    this.transitionOverlay?.finish();
    this.tutorialController.stop();
    this.tutorialOverlay?.setStep(null, false);
    this.sessionManager.reset(SESSION_STANDARD_THREE);
    this.applyScenarioForPhase(SCENARIO_NORMAL, 'orientation');
    this.resetPlayerToPosition(this.room.playerSpawn);
    this.startMenuOverlay?.setVisible(true, page);
    this.syncSessionHud();
  }

  private requestReturnToMenu(): void {
    const snap = this.sessionManager.getSnapshot();
    const isActiveTimedRun =
      snap.mode === 'standard' &&
      (snap.state === 'orientation' ||
        snap.state === 'investigating' ||
        snap.state === 'reviewing_deductions' ||
        snap.state === 'finalizing_deductions');

    if (isActiveTimedRun) {
      this.confirmModal?.open(
        'Abandon Investigation?',
        'Returning to the menu will end your current investigation.',
        'Abandon'
      );
      return;
    }

    this.returnToReadyMenu('home');
  }

  private handleHudSubmitAction(): void {
    const snap = this.sessionManager.getSnapshot();
    if (snap.state === 'orientation') {
      this.sessionManager.finishOrientation();
      return;
    }

    if (
      snap.state === 'investigating' ||
      snap.state === 'tutorial' ||
      snap.state === 'reviewing_deductions' ||
      snap.state === 'finalizing_deductions'
    ) {
      this.openSubmitRealityModal();
    }
  }

  private preparedScenarioSeed: string | null = null;

  private applyScenarioForPhase(
    scenario: ScenarioManifest,
    phase: 'tutorial' | 'orientation' | 'investigating'
  ): void {
    if (phase === 'orientation') this.closeAllGameplayModals();
    const preserveNormal =
      phase === 'investigating' && this.preparedScenarioSeed === scenario.seed;
    const normalClock = this.anomalyEngine.getEffectiveClockSeconds();
    this.anomalyEngine.loadScenario(scenario);
    if (preserveNormal) {
      this.anomalyEngine.preserveNormalClock(normalClock);
      this.stateStore.clearInteractionCounters();
      this.investigationLog.clearPreparationRecords();
      this.observationLogOverlay?.updateRecords(
        this.investigationLog.getRecords()
      );
    }
    this.preparedScenarioSeed = phase === 'orientation' ? scenario.seed : null;
    this.latestOverrides = undefined;
    this.syncPhysicalRoom(undefined);
    this.lastDeductionStatus = null;
    if (!preserveNormal) this.stateStore.reset(scenario.initialObjectOverrides);

    // Restore default chair coordinates across visuals, static physics collider, and occlusion
    const defaultChair = this.room.objects.find((o) => o.id === 'chair');
    if (defaultChair !== undefined) {
      this.relocateChair(defaultChair.groundPosition);
    }

    for (const [id, rendered] of this.renderedObjectsById.entries()) {
      rendered.applyRuntimeState(this.stateStore.getState(id), false);
    }

    const startClock = computeClockReading(
      this.anomalyEngine.getEffectiveClockSeconds(),
      0
    );
    for (const rendered of this.renderedObjectsById.values()) {
      rendered.updateDynamicVisuals(startClock, 0);
    }

    // Preserve player position across reality shifts when safe & non-overlapping
    if (this.playerBody !== null) {
      const currentGround = {
        x: this.playerBody.center.x,
        y: this.playerBody.bottom,
      };
      const safePos = this.isPlayerGroundPositionSafe(currentGround)
        ? currentGround
        : this.room.playerSpawn;
      this.resetPlayerToPosition(safePos);
    }

    this.inRangeSet.clear();
    this.setSelectedTarget(null);
    this.inputController?.resetAll();
  }

  private isPlayerGroundPositionSafe(ground: Point2D): boolean {
    const bounds = this.room.dimensions.floorBounds;
    const hw = PLAYER_FOOTPRINT.width / 2;
    const h = PLAYER_FOOTPRINT.height;
    const playerRect: Rect = {
      x: ground.x - hw,
      y: ground.y - h,
      width: PLAYER_FOOTPRINT.width,
      height: h,
    };

    if (
      playerRect.x < bounds.x + 2 ||
      playerRect.x + playerRect.width > bounds.x + bounds.width - 2 ||
      playerRect.y < bounds.y + 2 ||
      playerRect.y + playerRect.height > bounds.y + bounds.height - 2
    ) {
      return false;
    }

    for (const obj of this.room.objects) {
      const rect = resolveFootprintWorldRect(obj);
      if (rect !== null && rectsOverlap(playerRect, rect)) {
        return false;
      }
    }
    return true;
  }

  private resetPlayerToPosition(ground: Point2D): void {
    this.previousMotionGround = ground;
    this.facing = 's';
    if (this.playerBody !== null) {
      this.playerBody.reset(ground.x, ground.y - PLAYER_FOOTPRINT.height / 2);
      this.playerBody.setVelocity(0, 0);
    }
    this.characterVisual?.update(ground.x, ground.y, this.facing, false, 0);
    this.mirrorReflection?.update(ground, this.facing, false, 0);
  }

  private loadPracticeScenario(scenario: ScenarioManifest): void {
    if (!this.sessionManager.getManifest().allowDeveloperControls) {
      return;
    }
    this.startSessionManifest(createPracticeSessionManifest(scenario));
  }

  private resetPracticeScenario(): void {
    if (!this.sessionManager.getManifest().allowDeveloperControls) {
      return;
    }
    this.startSessionManifest(this.sessionManager.getManifest());
    this.eventBus.emit('investigationReset', { timestampSeconds: 0 });
  }

  private canInteractInCurrentState(state: SessionState): boolean {
    return (
      state === 'tutorial' ||
      state === 'orientation' ||
      state === 'investigating' ||
      state === 'reviewing_deductions'
    );
  }

  private canRecordDeductionNow(): boolean {
    const state = this.sessionManager.getState();
    return (
      state === 'investigating' ||
      state === 'reviewing_deductions' ||
      state === 'finalizing_deductions' ||
      state === 'tutorial'
    );
  }

  private syncSessionHud(snapshot = this.sessionManager.getSnapshot()): void {
    const active =
      snapshot.state !== 'ready' &&
      snapshot.state !== 'completed' &&
      snapshot.state !== 'abandoned';

    let phaseLabel = 'READY';
    let remainingSeconds: number | null = snapshot.realityRemainingSeconds;
    let submitLabel = 'SUBMIT';
    let canSubmit = false;

    if (snapshot.state === 'orientation') {
      phaseLabel = `REALITY ${snapshot.currentRealityIndex + 1} / ${snapshot.totalRealities} - LOOK AROUND`;
      remainingSeconds = snapshot.orientationRemainingSeconds;
      submitLabel = 'BEGIN';
      canSubmit = true;
    } else if (snapshot.state === 'tutorial') {
      phaseLabel = 'TUTORIAL';
      remainingSeconds = null;
      submitLabel = 'SUBMIT';
      canSubmit = true;
    } else if (snapshot.state === 'finalizing_deductions') {
      phaseLabel = 'FINISH REPORTS';
      remainingSeconds = snapshot.finalizingRemainingSeconds;
      submitLabel = 'FINISH';
      canSubmit = true;
    } else if (snapshot.mode === 'practice') {
      phaseLabel = 'PRACTICE';
      remainingSeconds = null;
      submitLabel = 'REVIEW';
      canSubmit = snapshot.state === 'investigating';
    } else if (
      snapshot.state === 'investigating' ||
      snapshot.state === 'reviewing_deductions'
    ) {
      const cur = String(snapshot.currentRealityIndex + 1).padStart(2, '0');
      const tot = String(snapshot.totalRealities).padStart(2, '0');
      phaseLabel = `REALITY ${cur} / ${tot}`;
      submitLabel = 'SUBMIT';
      canSubmit = true;
    } else if (snapshot.state === 'reality_transition') {
      phaseLabel = 'SHIFTING...';
      canSubmit = false;
    }

    const canReport = this.canRecordDeductionNow();

    this.hudOverlay?.updateStatus({
      state: snapshot.state,
      phaseLabel,
      remainingSeconds,
      draftCount: snapshot.draftCount,
      maxDrafts: snapshot.maxDeductionsPerReality,
      declaredStable: snapshot.declaredStable,
      canReport,
      submitLabel,
      canSubmit,
    });

    this.zoomControls?.setVisible(active);
    this.observationLogOverlay?.setButtonVisible(active);
    this.observationLogOverlay?.setReportEnabled(canReport);
    this.inspectionModal?.setReportEnabled(canReport);
    this.interactionPrompt?.setReportEnabled(canReport);
    this.virtualControls?.setReportEnabled(canReport);
    this.virtualControls?.setSuppressed(
      !active || this.isOverlayBlockingWorld()
    );
  }

  private getCurrentRecordRealityNumber(): number {
    const snap = this.sessionManager.getSnapshot();
    if (snap.state === 'orientation' || snap.state === 'tutorial') {
      return 0;
    }
    return snap.currentRealityIndex + 1;
  }

  private getCurrentRecordPhaseLabel(): string {
    const snap = this.sessionManager.getSnapshot();
    if (snap.state === 'orientation') return 'Look around';
    if (snap.state === 'tutorial') return 'Tutorial';
    return `Reality 0${snap.currentRealityIndex + 1}`;
  }

  private isAnyModalExceptNotebookOpen(): boolean {
    return (
      (this.startMenuOverlay?.isVisible() ?? false) ||
      (this.inspectionModal?.isOpen() ?? false) ||
      (this.reportModal?.isOpen() ?? false) ||
      (this.submitRealityModal?.isOpen() ?? false) ||
      (this.resultsModal?.isOpen() ?? false) ||
      (this.confirmModal?.isOpen() ?? false)
    );
  }

  private isOverlayBlockingWorld(): boolean {
    return (
      (this.startMenuOverlay?.isVisible() ?? false) ||
      (this.inspectionModal?.isOpen() ?? false) ||
      (this.observationLogOverlay?.isOpen() ?? false) ||
      (this.reportModal?.isOpen() ?? false) ||
      (this.submitRealityModal?.isOpen() ?? false) ||
      (this.resultsModal?.isOpen() ?? false) ||
      (this.confirmModal?.isOpen() ?? false)
    );
  }

  private closeAllGameplayModals(): void {
    this.inspectionModal?.close();
    this.reportModal?.close();
    if (this.input.keyboard !== null) {
      this.input.keyboard.enabled = true;
    }
    this.submitRealityModal?.close();
    this.observationLogOverlay?.setOpen(
      false,
      this.investigationLog.getRecords()
    );
    this.confirmModal?.close();
  }

  private syncPhysicalRoom(overrides?: AnomalyVisualOverrides): boolean {
    const signature = JSON.stringify([
      overrides?.chairPosition,
      overrides?.chairEmptyHidden,
      overrides?.bedImpossibleExtended,
    ]);
    if (signature === this.physicalSignature) return false;
    this.physicalSignature = signature;
    this.physicalRoom = resolvePhysicalRoom(this.room, overrides);
    this.blockingObstacles = buildBlockingObstacles(this.physicalRoom);
    for (const def of this.physicalRoom.objects) {
      const zone = this.staticZonesById.get(def.id);
      if (!zone || !(zone.body instanceof Phaser.Physics.Arcade.StaticBody))
        continue;
      const rect = resolveFootprintWorldRect(def);
      zone.body.enable = rect !== null;
      if (!rect) continue;
      zone.setPosition(rect.x + rect.width / 2, rect.y + rect.height / 2);
      zone.setSize(rect.width, rect.height);
      zone.body.setSize(rect.width, rect.height, true);
      zone.body.updateFromGameObject();
      this.renderedObjectsById.get(def.id)?.updateDepth(def.groundPosition.y);
    }
    if (!this.playerBody) return false;
    const ground = { x: this.playerBody.center.x, y: this.playerBody.bottom };
    const safe = findSafeGroundPosition(
      ground,
      PLAYER_FOOTPRINT,
      this.physicalRoom
    );
    if (safe.x === ground.x && safe.y === ground.y) return false;
    this.resetPlayerToPosition(safe);
    return true;
  }

  private relocateChair(pos: Point2D): void {
    const renderedChair = this.renderedObjectsById.get('chair');
    if (renderedChair !== undefined) {
      renderedChair.setGroundPosition(pos.x, pos.y);
    }

    const chairZone = this.staticZonesById.get('chair');
    if (chairZone !== undefined) {
      chairZone.setPosition(pos.x, pos.y - 16);
      if (chairZone.body instanceof Phaser.Physics.Arcade.StaticBody) {
        chairZone.body.updateFromGameObject();
      }
    }

    const occEntry = this.occludables.find((e) => e.target.id === 'chair');
    if (occEntry !== undefined) {
      occEntry.target = {
        ...occEntry.target,
        groundX: pos.x,
        groundY: pos.y,
      };
      const idx = this.occlusionTargets.findIndex((t) => t.id === 'chair');
      if (idx >= 0) {
        this.occlusionTargets[idx] = occEntry.target;
      }
    }
  }

  private syncRangeEvents(currentInRangeIds: readonly string[]): void {
    const nextSet = new Set(currentInRangeIds);

    for (const id of nextSet) {
      if (!this.inRangeSet.has(id)) {
        const def = this.room.objects.find((o) => o.id === id);
        if (def !== undefined) {
          this.eventBus.emit('playerEnteredInteractionRange', {
            objectId: id,
            kind: def.kind,
          });
        }
      }
    }

    for (const id of this.inRangeSet) {
      if (!nextSet.has(id)) {
        const def = this.room.objects.find((o) => o.id === id);
        if (def !== undefined) {
          this.eventBus.emit('playerExitedInteractionRange', {
            objectId: id,
            kind: def.kind,
          });
        }
      }
    }

    this.inRangeSet = nextSet;
  }

  private setSelectedTarget(nextId: string | null): void {
    let nextLabel: string | null = null;
    let mobileLabel: string | null = null;

    if (nextId !== null) {
      const def = this.room.objects.find((o) => o.id === nextId);
      if (def !== undefined) {
        const info = getPrimaryPromptInfo(
          def.kind,
          this.stateStore.getState(nextId)
        );
        nextLabel = info.promptLabel;
        mobileLabel = info.mobileLabel;
      }
    }

    if (
      nextId !== this.selectedTargetId ||
      nextLabel !== this.activeActionLabel
    ) {
      const previousId = this.selectedTargetId;
      this.selectedTargetId = nextId;
      this.activeActionLabel = nextLabel;

      this.virtualControls?.setContextualAction(mobileLabel);

      if (previousId !== nextId) {
        this.eventBus.emit('interactionTargetChanged', {
          previousObjectId: previousId,
          nextObjectId: nextId,
          actionLabel: nextLabel,
        });
      }
    }
  }

  private performPrimaryInteraction(objectId: string): void {
    this.performObjectActionById(objectId, 'primary');
  }

  private performObjectActionById(objectId: string, actionId: string): void {
    const clock = computeClockReading(
      this.anomalyEngine.getEffectiveClockSeconds(),
      0
    );
    const outcome = applyObjectAction(
      this.stateStore,
      this.room,
      objectId,
      actionId,
      clock,
      {
        tvHiddenChannelUnlocked: Boolean(
          this.latestOverrides?.tvHiddenChannelUnlocked
        ),
      }
    );
    if (outcome === null) return;

    this.anomalyEngine.notifyObjectAction(
      objectId,
      actionId,
      outcome.nextState.isOn,
      outcome.nextState.isOpen,
      'player'
    );

    const rendered = this.renderedObjectsById.get(objectId);
    if (rendered !== undefined) {
      rendered.applyRuntimeState(outcome.nextState, true, this.latestOverrides);
    }

    if (this.tutorialController.isActive()) {
      if (outcome.opensInspection) {
        this.tutorialController.onObjectInspected();
      } else {
        this.tutorialController.onObjectInteracted();
      }
    }

    this.eventBus.emit('objectActionPerformed', {
      objectId,
      actionId,
      label: outcome.actionLabel,
      timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
    });

    if (outcome.stateChanged) {
      this.eventBus.emit('objectStateChanged', {
        objectId,
        kind: outcome.kind,
        previousState: outcome.previousState,
        nextState: outcome.nextState,
        origin: 'player',
      });

      const def = this.room.objects.find((o) => o.id === objectId);
      if (def !== undefined) {
        const record = this.investigationLog.addRecord({
          objectId,
          objectLabel: def.label,
          actionPerformed: outcome.actionLabel,
          stateSummary: outcome.summary,
          timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
          clockTotalSeconds: this.anomalyEngine.getEffectiveClockSeconds(),
          kind: 'interaction',
          realityNumber: this.getCurrentRecordRealityNumber(),
          phaseLabel: this.getCurrentRecordPhaseLabel(),
        });
        this.observationLogOverlay?.updateRecords(
          this.investigationLog.getRecords()
        );
        this.eventBus.emit('observationRecorded', { record });
      }
    }

    if (outcome.audioCue !== null) {
      this.eventBus.emit('audioCue', {
        cue: outcome.audioCue,
        objectId,
      });
    }

    if (outcome.opensInspection) {
      this.openInspectionForObject(objectId);
    } else if (this.inspectionModal?.isOpen()) {
      const def = this.room.objects.find((o) => o.id === objectId);
      if (def !== undefined && this.mirrorReflection !== null) {
        this.inspectionModal.refresh(
          def,
          outcome.nextState,
          clock,
          this.mirrorReflection.getLatestState(),
          this.latestOverrides
        );
      }
    }

    this.setSelectedTarget(this.selectedTargetId);
  }

  private openInspectionForObject(objectId: string): void {
    const def = this.room.objects.find((o) => o.id === objectId);
    if (def === undefined || this.inspectionModal === null) return;

    this.anomalyEngine.notifyObjectInspected(objectId);
    if (this.tutorialController.isActive()) {
      this.tutorialController.onObjectInspected();
    }

    const clock = computeClockReading(
      this.anomalyEngine.getEffectiveClockSeconds(),
      0
    );
    const reflection = this.mirrorReflection?.getLatestState() ?? {
      visible: false,
      worldX: 576,
      worldY: 150,
      facing: 's' as const,
      isMoving: false,
      scale: 0.8,
      alpha: 0,
    };

    this.inputController?.resetMovement();
    this.virtualControls?.setSuppressed(true);
    this.interactionPrompt?.setSuppressed(true);
    this.observationLogOverlay?.setOpen(
      false,
      this.investigationLog.getRecords()
    );
    this.reportModal?.close();
    this.submitRealityModal?.close();

    this.inspectionModal.open(
      def,
      this.stateStore.getState(objectId),
      clock,
      reflection,
      this.latestOverrides
    );

    this.eventBus.emit('objectInspected', {
      objectId: def.id,
      kind: def.kind,
    });
    if (def.kind === 'mirror') {
      this.eventBus.emit('playerObservationStarted', {
        objectId: def.id,
        kind: def.kind,
      });
    }
  }

  private closeActiveInspection(): void {
    const activeId = this.inspectionModal?.getActiveObjectId() ?? null;
    if (activeId === null) return;

    const def = this.room.objects.find((o) => o.id === activeId);
    this.inspectionModal?.close();
    this.inputController?.resetMovement();
    this.virtualControls?.setSuppressed(false);
    this.interactionPrompt?.setSuppressed(false);

    if (def !== undefined && def.kind === 'mirror') {
      this.eventBus.emit('playerObservationEnded', {
        objectId: def.id,
        kind: def.kind,
      });
    }
  }

  private openReportModal(
    initialObjectId?: string,
    editingDraft?: DraftDeduction
  ): void {
    if (this.reportModal === null || !this.canRecordDeductionNow()) return;

    const mode =
      this.sessionManager.getManifest().mode === 'practice'
        ? 'immediate'
        : 'draft';

    if (this.input.keyboard !== null) {
      this.input.keyboard.enabled = false;
    }
    this.inputController?.resetAll();
    this.virtualControls?.setSuppressed(true);
    this.interactionPrompt?.setSuppressed(true);
    this.inspectionModal?.close();
    this.submitRealityModal?.close();
    this.observationLogOverlay?.setOpen(
      false,
      this.investigationLog.getRecords()
    );

    this.sessionManager.setReportWriting(true);
    this.playerBody?.setVelocity(0, 0);
    this.reportModal.open({
      mode,
      ...(initialObjectId !== undefined ? { initialObjectId } : {}),
      ...(editingDraft !== undefined ? { editingDraft } : {}),
    });
  }

  private closeReportModal(): void {
    if (this.reportModal === null) return;
    this.reportModal.close();
    this.sessionManager.setReportWriting(false);
    if (this.input.keyboard !== null) {
      this.input.keyboard.enabled = true;
    }
    this.inputController?.resetAll();

    if (this.sessionManager.getState() === 'finalizing_deductions') {
      this.openSubmitRealityModal();
      return;
    }

    this.virtualControls?.setSuppressed(false);
    this.interactionPrompt?.setSuppressed(false);
  }

  private handleReportModalSubmit(
    submission: DeductionSubmission,
    editingDraftId: string | null
  ): ReportModalSubmitOutcome {
    const manifest = this.sessionManager.getManifest();
    const objLabel = getReportableObjectLabel(submission.objectId);
    const additionalList =
      submission.additionalObjectIds ??
      (submission.linkedObjectId !== undefined
        ? [submission.linkedObjectId]
        : []);
    const linkSuffix =
      additionalList.length > 0
        ? ` (+ ${additionalList.map(getReportableObjectLabel).join(', ')})`
        : '';
    const reportText = (submission.reportText ?? '').trim();
    const displayText =
      reportText.length > 0
        ? reportText
        : getDeductionChoiceLabel(
            submission.objectId,
            submission.deductionId ?? ''
          );

    // Practice mode: immediate validation feedback & resolution for experimentation
    if (manifest.mode === 'practice') {
      let validationStatus: DeductionValidationStatus;
      let matchedAnomalyId: string | null;
      let feedbackMessage: string;
      let resolvedDeductionId = submission.deductionId ?? '';

      if (reportText.length > 0) {
        const snapshots = this.anomalyEngine.getSnapshots();
        const evidence = buildEvidenceSnapshot(
          snapshots,
          DEFAULT_ANOMALY_REGISTRY
        );
        const hybrid = evaluateHybridReportSync({
          objectId: submission.objectId,
          ...(additionalList.length > 0
            ? { additionalObjectIds: additionalList }
            : {}),
          text: reportText,
          evidence,
        });
        matchedAnomalyId = hybrid.matchedAnomalyId;
        resolvedDeductionId =
          hybrid.canonicalDeductionId ?? resolvedDeductionId;
        feedbackMessage = hybrid.groundedExplanation;

        const alreadyResolved =
          matchedAnomalyId !== null &&
          snapshots.some(
            (s) => s.id === matchedAnomalyId && s.lifecycle === 'resolved'
          );
        if (
          alreadyResolved &&
          (hybrid.outcome === 'full' || hybrid.outcome === 'partial_compound')
        ) {
          validationStatus = 'duplicate';
          feedbackMessage =
            'This anomaly has already been resolved in practice mode.';
        } else if (hybrid.outcome === 'full') {
          validationStatus =
            matchedAnomalyId === 'A12' ? 'confirmed-compound' : 'correct';
        } else if (hybrid.outcome === 'partial_compound') {
          validationStatus = 'partial-compound';
        } else if (hybrid.outcome === 'insufficient_evidence') {
          validationStatus = 'insufficient-evidence';
        } else {
          validationStatus = 'incorrect';
        }
      } else {
        const result = validateDeduction(
          submission,
          this.anomalyEngine,
          DEFAULT_ANOMALY_REGISTRY
        );
        validationStatus = result.status;
        matchedAnomalyId = result.matchedAnomalyId;
        feedbackMessage = result.feedbackMessage;
      }

      this.lastDeductionStatus = `${validationStatus}${matchedAnomalyId ? ` (${matchedAnomalyId})` : ''}`;

      const isConfirmed =
        validationStatus === 'correct' ||
        validationStatus === 'confirmed-compound';
      if (isConfirmed && matchedAnomalyId !== null) {
        this.anomalyEngine.markResolved(matchedAnomalyId);
      }

      this.investigationLog.addRecord({
        objectId: submission.objectId,
        objectLabel: `${objLabel}${linkSuffix}`,
        actionPerformed: displayText,
        stateSummary: feedbackMessage,
        timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
        clockTotalSeconds: this.anomalyEngine.getEffectiveClockSeconds(),
        kind: isConfirmed ? 'discovery' : 'deduction',
        verified: isConfirmed,
        realityNumber: this.getCurrentRecordRealityNumber(),
        phaseLabel: this.getCurrentRecordPhaseLabel(),
        deductionId: resolvedDeductionId,
        ...(reportText.length > 0 ? { reportText } : {}),
        ...(additionalList.length > 0
          ? { additionalObjectIds: additionalList }
          : {}),
        ...(submission.linkedObjectId !== undefined
          ? { linkedObjectId: submission.linkedObjectId }
          : {}),
      });
      this.observationLogOverlay?.updateRecords(
        this.investigationLog.getRecords()
      );
      this.eventBus.emit('deductionEvaluated', {
        targetObjectId: submission.objectId,
        deductionId: resolvedDeductionId,
        status: validationStatus,
      });
      this.eventBus.emit('audioCue', {
        cue: 'report-logged',
        objectId: submission.objectId,
      });

      return {
        accepted: true,
        feedbackMessage,
        tone: isConfirmed
          ? 'success'
          : validationStatus === 'partial-compound'
            ? 'warning'
            : 'error',
        validation: {
          status: validationStatus,
          matchedAnomalyId,
          feedbackMessage,
        },
      };
    }

    // Standard & Tutorial modes: record or update draft neutrally without leaking correctness
    if (editingDraftId !== null) {
      const upd = this.sessionManager.updateDraftDeduction(
        editingDraftId,
        submission
      );
      if (!upd.ok) {
        return {
          accepted: false,
          feedbackMessage: upd.reason,
          tone: 'error',
        };
      }
      this.investigationLog.updateDraftRecord(editingDraftId, {
        objectId: submission.objectId,
        objectLabel: `${objLabel}${linkSuffix}`,
        actionPerformed: displayText,
        stateSummary: 'Saved draft',
        deductionId: submission.deductionId ?? '',
        ...(reportText.length > 0 ? { reportText } : {}),
        ...(additionalList.length > 0
          ? { additionalObjectIds: additionalList }
          : {}),
        ...(submission.linkedObjectId !== undefined
          ? { linkedObjectId: submission.linkedObjectId }
          : {}),
      });
      this.observationLogOverlay?.updateRecords(
        this.investigationLog.getRecords()
      );
      this.syncSessionHud();
      return {
        accepted: true,
        feedbackMessage: 'Deduction draft updated.',
        tone: 'neutral',
      };
    }

    const add = this.sessionManager.addDraftDeduction(submission);
    if (!add.ok) {
      return {
        accepted: false,
        feedbackMessage: add.reason,
        tone: 'error',
      };
    }

    if (this.tutorialController.isActive()) {
      this.tutorialController.onDraftRecorded(
        submission.objectId,
        submission.deductionId ?? '',
        reportText
      );
    }

    this.investigationLog.addRecord({
      objectId: submission.objectId,
      objectLabel: `${objLabel}${linkSuffix}`,
      actionPerformed: displayText,
      stateSummary: 'Saved draft',
      timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
      clockTotalSeconds: this.anomalyEngine.getEffectiveClockSeconds(),
      kind: 'deduction',
      verified: false,
      realityNumber: this.getCurrentRecordRealityNumber(),
      phaseLabel: this.getCurrentRecordPhaseLabel(),
      draftId: add.draft.id,
      deductionId: submission.deductionId ?? '',
      ...(reportText.length > 0 ? { reportText } : {}),
      ...(additionalList.length > 0
        ? { additionalObjectIds: additionalList }
        : {}),
      ...(submission.linkedObjectId !== undefined
        ? { linkedObjectId: submission.linkedObjectId }
        : {}),
    });
    this.observationLogOverlay?.updateRecords(
      this.investigationLog.getRecords()
    );
    this.eventBus.emit('audioCue', {
      cue: 'report-logged',
      objectId: submission.objectId,
    });
    this.syncSessionHud();

    return {
      accepted: true,
      feedbackMessage: 'Deduction recorded.',
      tone: 'neutral',
    };
  }

  private openSubmitRealityModal(): void {
    if (this.submitRealityModal === null) return;
    if (this.sessionManager.getState() === 'investigating') {
      this.sessionManager.openReview();
    }
    if (this.input.keyboard !== null) {
      this.input.keyboard.enabled = true;
    }
    this.inputController?.resetMovement();
    this.virtualControls?.setSuppressed(true);
    this.interactionPrompt?.setSuppressed(true);
    this.inspectionModal?.close();
    this.reportModal?.close();
    this.observationLogOverlay?.setOpen(
      false,
      this.investigationLog.getRecords()
    );

    const snap = this.sessionManager.getSnapshot();
    const cur = String(snap.currentRealityIndex + 1).padStart(2, '0');
    const tot = String(snap.totalRealities).padStart(2, '0');
    const finalizingLocked = snap.state === 'finalizing_deductions';
    const title = finalizingLocked
      ? 'FINISH YOUR REPORTS'
      : snap.mode === 'tutorial'
        ? 'COMPLETE TUTORIAL'
        : snap.mode === 'practice'
          ? 'PRACTICE REPORTS'
          : `FINISH REALITY ${cur} / ${tot}`;

    this.submitRealityModal.open({
      title,
      remainingSeconds: finalizingLocked
        ? snap.finalizingRemainingSeconds
        : snap.realityRemainingSeconds,
      drafts: this.sessionManager.getDraftsForCurrentReality(),
      maxDrafts: snap.maxDeductionsPerReality,
      declaredStable: snap.declaredStable,
      finalizingLocked,
    });
  }

  private refreshSubmitModal(): void {
    if (this.submitRealityModal === null || !this.submitRealityModal.isOpen()) {
      return;
    }
    const snap = this.sessionManager.getSnapshot();
    const cur = String(snap.currentRealityIndex + 1).padStart(2, '0');
    const tot = String(snap.totalRealities).padStart(2, '0');
    const finalizingLocked = snap.state === 'finalizing_deductions';
    const title = finalizingLocked
      ? 'FINISH YOUR REPORTS'
      : snap.mode === 'tutorial'
        ? 'COMPLETE TUTORIAL'
        : snap.mode === 'practice'
          ? 'PRACTICE REPORTS'
          : `FINISH REALITY ${cur} / ${tot}`;

    this.submitRealityModal.update({
      title,
      remainingSeconds: finalizingLocked
        ? snap.finalizingRemainingSeconds
        : snap.realityRemainingSeconds,
      drafts: this.sessionManager.getDraftsForCurrentReality(),
      maxDrafts: snap.maxDeductionsPerReality,
      declaredStable: snap.declaredStable,
      finalizingLocked,
    });
  }

  private closeSubmitRealityModal(): void {
    if (this.submitRealityModal === null) return;
    if (this.sessionManager.getState() === 'finalizing_deductions') {
      return;
    }
    this.submitRealityModal.close();
    if (this.sessionManager.getState() === 'reviewing_deductions') {
      this.sessionManager.closeReview();
    }
    this.inputController?.resetMovement();
    this.virtualControls?.setSuppressed(false);
    this.interactionPrompt?.setSuppressed(false);
  }

  private confirmSubmitCurrentReality(): void {
    const snap = this.sessionManager.getSnapshot();
    const lockRealityNumber = snap.currentRealityIndex + 1;
    const capturedSnapshots = this.anomalyEngine.getSnapshots();

    if (this.tutorialController.isActive()) {
      this.tutorialController.onRealitySubmitted();
    }

    this.submitRealityModal?.close();
    this.investigationLog.lockRealityRecords(lockRealityNumber);
    this.observationLogOverlay?.updateRecords(
      this.investigationLog.getRecords()
    );

    this.sessionManager.submitCurrentReality(
      this.anomalyEngine,
      capturedSnapshots
    );
  }

  private recordPlayerReport(objectId: string): void {
    const def = this.room.objects.find((o) => o.id === objectId);
    if (def === undefined) return;

    const clock = computeClockReading(
      this.anomalyEngine.getEffectiveClockSeconds(),
      0
    );
    const state = this.stateStore.getState(objectId);
    const summary = describeObjectState(
      def.kind,
      state,
      clock,
      this.latestOverrides
    );

    const record = this.investigationLog.addRecord({
      objectId,
      objectLabel: def.label,
      actionPerformed: 'Observation reported',
      stateSummary: summary,
      timestampSeconds: this.anomalyEngine.getElapsedSeconds(),
      clockTotalSeconds: this.anomalyEngine.getEffectiveClockSeconds(),
      kind: 'report',
      realityNumber: this.getCurrentRecordRealityNumber(),
      phaseLabel: this.getCurrentRecordPhaseLabel(),
    });

    this.observationLogOverlay?.updateRecords(
      this.investigationLog.getRecords()
    );
    this.eventBus.emit('observationRecorded', { record });
    this.eventBus.emit('audioCue', {
      cue: 'report-logged',
      objectId,
    });
  }

  private toggleNotebookOverlay(): void {
    if (this.observationLogOverlay === null) return;
    if (this.observationLogOverlay.isOpen()) {
      this.closeNotebookOverlay();
      return;
    }

    if (this.tutorialController.isActive()) {
      this.tutorialController.onNotebookOpened();
    }
    this.anomalyEngine.notifyObjectInspected('notebook');

    this.inputController?.resetMovement();
    this.virtualControls?.setSuppressed(true);
    this.interactionPrompt?.setSuppressed(true);
    this.observationLogOverlay.setOpen(
      true,
      this.investigationLog.getRecords()
    );
    this.eventBus.emit('audioCue', {
      cue: 'notebook-open',
      objectId: 'notebook',
    });
  }

  private closeNotebookOverlay(): void {
    if (this.observationLogOverlay === null) return;
    this.observationLogOverlay.setOpen(
      false,
      this.investigationLog.getRecords()
    );

    if (this.returnToResultsAfterLog) {
      this.returnToResultsAfterLog = false;
      const summary = this.sessionManager.getFinalSummary();
      if (summary !== null) {
        this.resultsModal?.open(summary);
        return;
      }
    }

    this.inputController?.resetMovement();
    this.virtualControls?.setSuppressed(false);
    this.interactionPrompt?.setSuppressed(false);
  }

  private stepZoom(direction: 'in' | 'out'): void {
    const framing = this.computeCurrentFraming();
    const next = stepInspectionZoom(
      this.inspectionZoom,
      direction,
      framing.overviewZoom,
      framing.maxZoom
    );
    if (next === this.inspectionZoom) {
      return;
    }
    this.inspectionZoom = next;
    if (this.tutorialController.isActive()) {
      this.tutorialController.onCameraZoomed(next !== null);
    }
    this.applyResponsiveLayout(this.scale.width, this.scale.height, false);
  }

  private resetToOverview(): void {
    if (this.inspectionZoom === null) {
      return;
    }
    this.inspectionZoom = null;
    if (this.tutorialController.isActive()) {
      this.tutorialController.onCameraZoomed(false);
    }
    this.applyResponsiveLayout(this.scale.width, this.scale.height, false);
  }

  private computeCurrentFraming(): CameraFraming {
    return computeCameraFraming({
      viewportWidth: this.scale.width / getDisplayDensity(this),
      viewportHeight: this.scale.height / getDisplayDensity(this),
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible:
        this.virtualControls?.isTouchModeEnabled() ?? false,
      inspectionZoom: this.inspectionZoom,
    });
  }

  private applyResponsiveLayout(
    width: number,
    height: number,
    snapCamera: boolean
  ): void {
    const mainCam = this.cameras.main;
    mainCam.setSize(width, height);

    if (this.uiCamera !== null) {
      this.uiCamera.setSize(width, height);
      const density = getDisplayDensity(this);
      this.uiCamera.setZoom(density);
      this.uiCamera.centerOn(width / density / 2, height / density / 2);
    }

    width /= getDisplayDensity(this);
    height /= getDisplayDensity(this);

    const framing = computeCameraFraming({
      viewportWidth: width,
      viewportHeight: height,
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible:
        this.virtualControls?.isTouchModeEnabled() ?? false,
      inspectionZoom: this.inspectionZoom,
    });

    this.activeFraming = framing;
    this.cameraMode = framing.mode;

    if (snapCamera) {
      this.currentZoom = framing.zoom;
      this.applyCameraStateForZoom(framing, framing.zoom, true);
    } else {
      this.applyCameraStateForZoom(framing, this.currentZoom, false);
    }

    const touchVisible = this.virtualControls?.isVisible() ?? false;
    this.virtualControls?.layout(width, height);
    this.hudOverlay?.layout(
      width,
      height,
      this.virtualControls?.isTouchModeEnabled() ?? false,
      this.cameraMode
    );
    this.zoomControls?.layout(width);
    this.zoomControls?.updateState(
      this.cameraMode,
      framing.zoom,
      framing.overviewZoom,
      framing.maxZoom
    );
    this.tutorialOverlay?.layout(width, height, touchVisible);
    this.inspectionModal?.layout(width, height);
    this.observationLogOverlay?.layout(width, height);
    this.reportModal?.layout(width, height);
    this.submitRealityModal?.layout(width, height);
    this.resultsModal?.layout(width, height);
    this.confirmModal?.layout(width, height);
    this.startMenuOverlay?.layout(width, height);
    this.transitionOverlay?.layout(width, height);
    this.debugOverlay?.layout(width);
  }

  private stepCameraTransition(dt: number): void {
    const framing = this.activeFraming;
    if (framing === null) {
      return;
    }

    const mainCam = this.cameras.main;
    const zoomChanged = Math.abs(this.currentZoom - framing.zoom) > 0.001;

    if (zoomChanged) {
      this.currentZoom = interpolateCameraZoom(
        this.currentZoom,
        framing.zoom,
        dt
      );
      this.applyCameraStateForZoom(framing, this.currentZoom, false);
    } else if (framing.mode === 'overview') {
      const targetScrollX = framing.worldCenterX - mainCam.width / 2;
      const targetScrollY = framing.worldCenterY - mainCam.height / 2;
      const dx = targetScrollX - mainCam.scrollX;
      const dy = targetScrollY - mainCam.scrollY;
      if (Math.abs(dx) > 0.4 || Math.abs(dy) > 0.4) {
        const t = Math.min(1, 10 * dt);
        mainCam.scrollX += dx * t;
        mainCam.scrollY += dy * t;
      } else {
        mainCam.centerOn(framing.worldCenterX, framing.worldCenterY);
      }
    }
  }

  private applyCameraStateForZoom(
    framing: CameraFraming,
    zoomValue: number,
    snapCenter: boolean
  ): void {
    const mainCam = this.cameras.main;
    mainCam.setZoom(zoomValue * getDisplayDensity(this));

    if (framing.mode === 'inspection') {
      const displayW = mainCam.width / mainCam.zoom;
      const displayH = mainCam.height / mainCam.zoom;
      const visualCenterX =
        BEDROOM_VISUAL_BOUNDS.x + BEDROOM_VISUAL_BOUNDS.width / 2;
      const visualCenterY =
        BEDROOM_VISUAL_BOUNDS.y + BEDROOM_VISUAL_BOUNDS.height / 2;
      const boundsW = Math.max(BEDROOM_VISUAL_BOUNDS.width + 48, displayW);
      const boundsH = Math.max(BEDROOM_VISUAL_BOUNDS.height + 48, displayH);

      mainCam.setBounds(
        visualCenterX - boundsW / 2,
        visualCenterY - boundsH / 2,
        boundsW,
        boundsH
      );

      if (this.characterVisual !== null) {
        mainCam.startFollow(
          this.characterVisual.container,
          false,
          0.14,
          0.14,
          0,
          -28
        );
        mainCam.setDeadzone(
          Math.round(displayW * 0.2),
          Math.round(displayH * 0.2)
        );
      }
    } else {
      mainCam.stopFollow();
      mainCam.removeBounds();
      if (snapCenter) {
        mainCam.centerOn(framing.worldCenterX, framing.worldCenterY);
      }
    }
  }

  private cleanup(): void {
    this.evaluationGeneration += 1;
    this.checkingEvaluation = false;
    if (this.onResizeHandler !== null) {
      this.scale.off('resize', this.onResizeHandler);
      this.onResizeHandler = null;
    }
    if (this.onWheelHandler !== null) {
      this.input.off('wheel', this.onWheelHandler);
      this.onWheelHandler = null;
    }
    if (this.onWorldPointerDownHandler !== null) {
      this.input.off('pointerdown', this.onWorldPointerDownHandler);
      this.onWorldPointerDownHandler = null;
    }
    if (
      typeof document !== 'undefined' &&
      this.onVisibilityChangeHandler !== null
    ) {
      document.removeEventListener(
        'visibilitychange',
        this.onVisibilityChangeHandler
      );
      this.onVisibilityChangeHandler = null;
    }
    if (typeof window !== 'undefined' && this.onWindowBlurHandler !== null) {
      window.removeEventListener('blur', this.onWindowBlurHandler);
      this.onWindowBlurHandler = null;
    }

    this.soundService?.destroy();
    this.soundService = null;
    this.eventBus.clear();

    for (const rendered of this.renderedObjectsById.values()) {
      rendered.destroy();
    }
    this.renderedObjectsById.clear();
    this.staticZonesById.clear();

    this.inputController?.destroy();
    this.inputController = null;
    this.virtualControls?.destroy();
    this.virtualControls = null;
    this.startMenuOverlay?.destroy();
    this.startMenuOverlay = null;
    this.hudOverlay?.destroy();
    this.hudOverlay = null;
    this.zoomControls?.destroy();
    this.zoomControls = null;
    this.interactionPrompt?.destroy();
    this.interactionPrompt = null;
    this.inspectionModal?.destroy();
    this.inspectionModal = null;
    this.observationLogOverlay?.destroy();
    this.observationLogOverlay = null;
    this.reportModal?.destroy();
    this.reportModal = null;
    this.submitRealityModal?.destroy();
    this.submitRealityModal = null;
    this.transitionOverlay?.destroy();
    this.transitionOverlay = null;
    this.tutorialOverlay?.destroy();
    this.tutorialOverlay = null;
    this.resultsModal?.destroy();
    this.resultsModal = null;
    this.confirmModal?.destroy();
    this.confirmModal = null;
    this.debugOverlay?.destroy();
    this.debugOverlay = null;
    this.mirrorReflection?.destroy();
    this.mirrorReflection = null;
    this.characterVisual?.destroy();
    this.characterVisual = null;
  }
}
