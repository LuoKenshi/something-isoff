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
  readonly symptomSummary: string;
};

export type ScenarioAnomalyEntry = {
  readonly anomalyId: string;
  readonly activationOverride?: ActivationCondition;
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

export type AnomalyVisualOverrides = {
  readonly reflectionOverride?: ReflectionOverride;
  readonly clockDirection: 1 | -1;
  readonly clockSpeed: number;
  readonly tvHiddenChannelUnlocked: boolean;
  readonly tvChannelZeroActive: boolean;
  readonly lampWrongShadowActive: boolean;
  readonly lampShadowSourceId: string | null;
  readonly wardrobeNestedDepth: number;
  readonly doorImpossibleView: boolean;
  readonly windowInverted: boolean;
  readonly pillowNote: {
    readonly visible: boolean;
    readonly text: string;
    readonly cycleIndex: number;
  } | null;
  readonly deskArrangement: 0 | 1 | 2;
  readonly chairPosition: Point2D | null;
  readonly fictionalNotebookEntry: string | null;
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
