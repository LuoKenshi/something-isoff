import type { AnomalyLifecycleState } from './anomalyTypes.ts';
import type { RuntimeObjectState } from './objectState.ts';
import type { RoomObjectKind } from './roomTypes.ts';
import type { SessionState } from './sessionTypes.ts';

export type StateChangeOrigin = 'player' | 'anomaly';

export type AudioCueType =
  | 'lamp-switch'
  | 'tv-power'
  | 'tv-channel'
  | 'door-move'
  | 'door-open'
  | 'door-close'
  | 'wardrobe-open'
  | 'wardrobe-close'
  | 'curtains'
  | 'book-open'
  | 'book-close'
  | 'page-turn'
  | 'footstep-wood'
  | 'footstep-rug'
  | 'clock-tick'
  | 'wardrobe-move'
  | 'pillow-move'
  | 'desk-inspect'
  | 'report-logged';

export type GameplayEventMap = {
  playerEnteredInteractionRange: {
    readonly objectId: string;
    readonly kind: RoomObjectKind;
  };
  playerExitedInteractionRange: {
    readonly objectId: string;
    readonly kind: RoomObjectKind;
  };
  interactionTargetChanged: {
    readonly previousObjectId: string | null;
    readonly nextObjectId: string | null;
    readonly actionLabel: string | null;
  };
  objectInspected: {
    readonly objectId: string;
    readonly kind: RoomObjectKind;
  };
  objectActionPerformed: {
    readonly objectId: string;
    readonly actionId: string;
    readonly label: string;
    readonly timestampSeconds: number;
  };
  objectStateChanged: {
    readonly objectId: string;
    readonly kind: RoomObjectKind;
    readonly previousState: RuntimeObjectState;
    readonly nextState: RuntimeObjectState;
    readonly origin?: StateChangeOrigin;
  };
  playerObservationStarted: {
    readonly objectId: string;
    readonly kind: RoomObjectKind;
  };
  playerObservationEnded: {
    readonly objectId: string;
    readonly kind: RoomObjectKind;
  };
  anomalyLifecycleChanged: {
    readonly anomalyId: string;
    readonly previousState: AnomalyLifecycleState;
    readonly nextState: AnomalyLifecycleState;
  };
  deductionEvaluated: {
    readonly targetObjectId: string;
    readonly deductionId: string;
    readonly status: string;
  };
  sessionStateChanged: {
    readonly previousState: SessionState;
    readonly nextState: SessionState;
    readonly realityIndex: number;
  };
  realityTransitionStarted: {
    readonly fromRealityIndex: number;
    readonly toRealityIndex: number;
  };
  realityTransitionCompleted: {
    readonly realityIndex: number;
  };
  sessionCompleted: {
    readonly sessionId: string;
    readonly realitiesCompleted: number;
    readonly accuracyPercent: number;
  };
  investigationReset: {
    readonly timestampSeconds: number;
  };
  audioCue: {
    readonly cue: AudioCueType;
    readonly objectId: string;
  };
};

export type EventListener<T> = (payload: T) => void;

type ChannelSetMap<TMap extends Record<string, unknown>> = {
  [K in keyof TMap]: Set<EventListener<TMap[K]>>;
};

function createEmptyChannels(): ChannelSetMap<GameplayEventMap> {
  return {
    playerEnteredInteractionRange: new Set(),
    playerExitedInteractionRange: new Set(),
    interactionTargetChanged: new Set(),
    objectInspected: new Set(),
    objectActionPerformed: new Set(),
    objectStateChanged: new Set(),
    playerObservationStarted: new Set(),
    playerObservationEnded: new Set(),
    anomalyLifecycleChanged: new Set(),
    deductionEvaluated: new Set(),
    sessionStateChanged: new Set(),
    realityTransitionStarted: new Set(),
    realityTransitionCompleted: new Set(),
    sessionCompleted: new Set(),
    investigationReset: new Set(),
    audioCue: new Set(),
  };
}

/**
 * Lightweight typed event bus for decoupling room object interactions,
 * UI/audio cues, and future Phase 3 anomaly behaviors from BedroomScene.
 */
export class TypedEventBus<TMap extends GameplayEventMap = GameplayEventMap> {
  private readonly channels: ChannelSetMap<GameplayEventMap> =
    createEmptyChannels();

  on<K extends keyof GameplayEventMap & keyof TMap>(
    event: K,
    listener: EventListener<GameplayEventMap[K]>
  ): () => void {
    const set = this.channels[event];
    set.add(listener);
    return () => {
      this.off(event, listener);
    };
  }

  off<K extends keyof GameplayEventMap & keyof TMap>(
    event: K,
    listener: EventListener<GameplayEventMap[K]>
  ): void {
    this.channels[event].delete(listener);
  }

  emit<K extends keyof GameplayEventMap & keyof TMap>(
    event: K,
    payload: GameplayEventMap[K]
  ): void {
    for (const listener of [...this.channels[event]]) {
      listener(payload);
    }
  }

  clear(): void {
    for (const set of Object.values(this.channels)) {
      set.clear();
    }
  }
}
