import type { RuntimeObjectState } from './objectState.ts';
import type { ReflectionOverride } from './reflection.ts';
import type { Point2D } from './roomTypes.ts';

export type AnomalyCategory =
  | 'physical'
  | 'behavioural'
  | 'spatial'
  | 'temporal'
  | 'reactive'
  | 'meta'
  | 'compound';

export type AnomalyDifficulty = 'intro' | 'standard' | 'subtle';

export type AnomalyLifecycleState =
  'configured' | 'active' | 'observable' | 'resolved' | 'deactivated';

export type ActivationCondition =
  | { readonly type: 'immediate' }
  | { readonly type: 'elapsed'; readonly seconds: number }
  | {
      readonly type: 'object_inspected';
      readonly objectId: string;
      readonly minCount?: number;
    }
  | {
      readonly type: 'object_action';
      readonly objectId: string;
      readonly actionId?: string;
      readonly minCount?: number;
    }
  | {
      readonly type: 'interaction_sequence';
      readonly steps: readonly {
        readonly objectId: string;
        readonly actionId?: string;
      }[];
    }
  | {
      readonly type: 'observation_zone';
      readonly objectId: string;
      readonly mode: 'enter' | 'exit' | 'dwell';
      readonly dwellSeconds?: number;
    }
  | {
      readonly type: 'look_away';
      readonly objectId: string;
      readonly durationSeconds: number;
    }
  | {
      readonly type: 'anomaly_state';
      readonly anomalyId: string;
      readonly state: AnomalyLifecycleState;
    };

export type SeededAnomalyParams = {
  readonly activationDelaySeconds?: number;
  readonly variant?: string;
  readonly missingFurnitureId?: string;
  readonly clockJumpMinutes?: number;
  readonly clockJumpIntervalSeconds?: number;
  readonly initialArrangement?: 0 | 1 | 2;
  readonly chairRouteSeed?: number;
  readonly predictionTargetObjectId?: string;
  readonly predictionAction?: string;
  readonly weatherSplitSide?: 'left-rain' | 'right-rain';
};

export type AnomalyDefinition = {
  readonly id: string;
  readonly internalName: string;
  readonly targetObjectIds: readonly string[];
  readonly primaryObjectId: string;
  readonly linkedObjectIds?: readonly string[];
  readonly categories: readonly AnomalyCategory[];
  readonly difficulty: AnomalyDifficulty;
  readonly compatibleEnvironments: readonly string[];
  readonly activation: ActivationCondition;
  readonly requiredInteractions: number;
  readonly acceptableDeductionId: string;
  readonly requiresLinkedObject?: boolean;
  readonly conflictsWith?: readonly string[];
  readonly compoundGroup?: string;
  /** Exclusive behaviour slots preventing incompatible mechanics from co-occurring. */
  readonly exclusiveGroups?: readonly string[];
  /** Interaction types required to trigger or verify this anomaly cleanly. */
  readonly requiredInteractionTypes?: readonly string[];
  /** Rendering subsystems exercised by this anomaly. */
  readonly requiredRenderingFeatures?: readonly string[];
  /** Human-readable trigger requirement summary for compatibility validation. */
  readonly triggerRequirements?: readonly string[];
  /** Typical discovery window in seconds within a 150s reality. */
  readonly expectedDiscoverySeconds?: number;
  /** Number of report slots required if discovered cleanly (default 1). */
  readonly reportBudgetCost?: number;
  /** Relative selection weight inside compatible random draws (default 1). */
  readonly generationWeight?: number;
  /** Allowed seeded parameter variations for generator reproducibility. */
  readonly allowedVariations?: {
    readonly variants?: readonly string[];
    readonly activationDelays?: readonly number[];
    readonly missingFurnitureIds?: readonly string[];
    readonly clockJumpMinutes?: readonly number[];
  };
  readonly symptomSummary: string;
};

export type ScenarioAnomalyEntry = {
  readonly anomalyId: string;
  readonly activationOverride?: ActivationCondition;
  readonly seededParams?: SeededAnomalyParams;
};

export type ScenarioManifest = {
  readonly id: string;
  readonly label: string;
  readonly seed: string;
  readonly environmentId: string;
  readonly anomalies: readonly ScenarioAnomalyEntry[];
  readonly initialObjectOverrides?: Readonly<
    Record<string, Partial<RuntimeObjectState>>
  >;
};

export type TvOverrideFeedMode =
  'frozen-room' | 'missing-furniture' | 'still-broadcasting' | 'rotated-room';

export type WardrobeInteriorMode =
  'nested' | 'flooded' | 'changing' | 'floating-clothes';

export type DoorInteriorMode =
  'bedroom-loop' | 'other-world' | 'bedroom-altered' | 'brick-wall';

export type WindowVisualMode =
  | 'inverted'
  | 'impossible-weather'
  | 'inside-outside'
  | 'following-moon'
  | 'two-moons';

export type TvFrozenRoomSnapshot = {
  readonly playerX: number;
  readonly playerY: number;
  readonly lampOn: boolean;
  readonly wardrobeOpen: boolean;
};

export type AnomalyVisualOverrides = {
  readonly reflectionOverride?: ReflectionOverride;
  readonly clockDirection: 1 | -1;
  readonly clockSpeed: number;
  readonly clockSecondaryOffsetSeconds?: number;
  readonly tvHiddenChannelUnlocked: boolean;
  readonly tvChannelZeroActive: boolean;
  readonly tvFeedOverride?: TvOverrideFeedMode;
  readonly tvFrozenSnapshot?: TvFrozenRoomSnapshot;
  readonly tvRoomSnapshot?: TvFrozenRoomSnapshot;
  readonly wardrobeFloatFrame?: number;
  readonly tvMissingFurnitureId?: 'bed' | 'wardrobe' | 'desk';
  readonly tvStillBroadcastingActive?: boolean;
  readonly lampWrongShadowActive: boolean;
  readonly lampShadowSourceId: string | null;
  readonly lampUnpoweredGlow?: boolean;
  readonly lampLightPoolPosition?: Point2D | null;
  readonly lampLightPoolOpposite?: boolean;
  readonly lampLightPoolFollowing?: boolean;
  readonly wardrobeNestedDepth: number;
  readonly wardrobeInteriorMode?: WardrobeInteriorMode;
  readonly wardrobeContentVariant?: 0 | 1 | 2;
  readonly doorImpossibleView: boolean;
  readonly doorHandleLeft?: boolean;
  readonly doorInteriorMode?: DoorInteriorMode;
  readonly doorOtherWorldVariant?: 'ocean' | 'void';
  readonly windowInverted: boolean;
  readonly windowMode?: WindowVisualMode;
  readonly windowMoonNormX?: number;
  readonly pillowNote: {
    readonly visible: boolean;
    readonly text: string;
    readonly cycleIndex: number;
  } | null;
  readonly bedUnderneathBumpActive?: boolean;
  readonly bedPattern?: 'diamonds' | 'circles';
  readonly bedBumpPhase?: number;
  readonly bedPillowFloating?: boolean;
  readonly bedImpossibleExtended?: boolean;
  readonly deskArrangement: 0 | 1 | 2;
  readonly deskEndlessPageActive?: boolean;
  readonly deskRewritingText?: string;
  readonly deskMugTilted?: boolean;
  readonly deskMugCount?: number;
  readonly chairPosition: Point2D | null;
  readonly chairFacingDir?: 'n' | 's' | 'e' | 'w';
  readonly chairElevationOffset?: number;
  readonly chairEmptyHidden?: boolean;
  readonly timeInfectionTargetId: string | null;
};

export type AnomalyRuntimeSnapshot = {
  readonly id: string;
  readonly internalName: string;
  readonly lifecycle: AnomalyLifecycleState;
  readonly targetObjectIds: readonly string[];
  readonly primaryObjectId: string;
  readonly elapsedActiveSeconds: number;
  readonly interactionCount: number;
  readonly symptomVisible: boolean;
  readonly debugDetail: string;
};
