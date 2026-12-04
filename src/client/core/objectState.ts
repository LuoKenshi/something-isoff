import type { AnomalyVisualOverrides } from './anomalyTypes.ts';
import type { AudioCueType } from './events.ts';
import type { RoomDefinition, RoomObjectKind } from './roomTypes.ts';
import {
  getDeskNotebookSpread,
  NOTEBOOK_SPREAD_COUNT,
} from './deskNotebook.ts';

export type TelevisionChannel =
  'weather' | 'abstract' | 'test-pattern' | 'room' | 'channel-zero';

export type DeskFocusItem = 'overview' | 'notebook' | 'mug';

export type RuntimeObjectState = {
  readonly isOn: boolean;
  readonly isOpen: boolean;
  readonly channel: TelevisionChannel;
  readonly pillowLifted: boolean;
  readonly curtainsOpen: boolean;
  readonly deskFocus: DeskFocusItem;
  readonly deskNotebookPage?: number;
  readonly variant: string;
  readonly interactionCount: number;
};

export type ObjectActionDefinition = {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly enabled: boolean;
};

export type ObjectActionOutcome = {
  readonly objectId: string;
  readonly kind: RoomObjectKind;
  readonly actionId: string;
  readonly actionLabel: string;
  readonly previousState: RuntimeObjectState;
  readonly nextState: RuntimeObjectState;
  readonly stateChanged: boolean;
  readonly summary: string;
  readonly audioCue: AudioCueType | null;
  readonly opensInspection: boolean;
};

export type ClockReading = {
  readonly totalSeconds: number;
  readonly hours24: number;
  readonly hours12: number;
  readonly minutes: number;
  readonly seconds: number;
  readonly formatted: string;
};

export const TV_CHANNELS: readonly TelevisionChannel[] = [
  'weather',
  'abstract',
  'test-pattern',
  'room',
];

export const TV_CHANNELS_EXTENDED: readonly TelevisionChannel[] = [
  'weather',
  'abstract',
  'test-pattern',
  'channel-zero',
  'room',
];

export const DEFAULT_CLOCK_START_SECONDS = 10 * 3600 + 10 * 60; // 10:10:00

/**
 * Pure deterministic investigation-relative clock calculation.
 * Supports arbitrary starting point or pre-computed effective total seconds
 * for continuous forward or reversed time progression.
 */
export function computeClockReading(
  baseSeconds: number,
  elapsedSeconds = 0,
  speedMultiplier = 1
): ClockReading {
  const raw = Math.floor(baseSeconds + elapsedSeconds * speedMultiplier);
  const daySeconds = ((raw % 86400) + 86400) % 86400;
  const hours24 = Math.floor(daySeconds / 3600);
  const minutes = Math.floor((daySeconds % 3600) / 60);
  const seconds = daySeconds % 60;
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;

  const pad = (n: number): string => String(n).padStart(2, '0');
  return {
    totalSeconds: daySeconds,
    hours24,
    hours12,
    minutes,
    seconds,
    formatted: `${pad(hours24)}:${pad(minutes)}:${pad(seconds)}`,
  };
}

/**
 * Builds the default runtime state for an object from its immutable RoomObjectDefinition.
 */
export function createDefaultObjectState(
  room: RoomDefinition,
  objectId: string
): RuntimeObjectState {
  const def = room.objects.find((o) => o.id === objectId);
  if (def === undefined) {
    return {
      isOn: false,
      isOpen: false,
      channel: 'weather',
      pillowLifted: false,
      curtainsOpen: true,
      deskFocus: 'overview',
      deskNotebookPage: 1,
      variant: 'default',
      interactionCount: 0,
    };
  }

  return {
    isOn: def.baseState.isOn ?? false,
    isOpen: def.baseState.isOpen ?? false,
    channel: 'weather',
    pillowLifted: false,
    curtainsOpen: true,
    deskFocus: 'overview',
    deskNotebookPage: 1,
    variant: def.baseState.variant ?? 'default',
    interactionCount: 0,
  };
}

/**
 * Isolated per-session state container keeping default room definitions immutable.
 */
export class SessionObjectStateStore {
  private readonly room: RoomDefinition;
  private readonly states = new Map<string, RuntimeObjectState>();

  constructor(room: RoomDefinition) {
    this.room = room;
    this.reset();
  }

  reset(
    overrides?: Readonly<Record<string, Partial<RuntimeObjectState>>>
  ): void {
    this.states.clear();
    for (const obj of this.room.objects) {
      const base = createDefaultObjectState(this.room, obj.id);
      const patch = overrides?.[obj.id];
      this.states.set(
        obj.id,
        patch !== undefined ? { ...base, ...patch } : base
      );
    }
  }

  getState(objectId: string): RuntimeObjectState {
    const existing = this.states.get(objectId);
    if (existing !== undefined) {
      return existing;
    }
    const created = createDefaultObjectState(this.room, objectId);
    this.states.set(objectId, created);
    return created;
  }

  setState(objectId: string, nextState: RuntimeObjectState): void {
    this.states.set(objectId, nextState);
  }

  clearInteractionCounters(): void {
    for (const [id, state] of this.states) {
      this.states.set(id, { ...state, interactionCount: 0 });
    }
  }

  getAllStates(): ReadonlyMap<string, RuntimeObjectState> {
    return this.states;
  }
}

/**
 * Returns the contextual primary prompt label and mobile short label for an object
 * based on its current runtime state.
 */
export function getPrimaryPromptInfo(
  kind: RoomObjectKind,
  state: RuntimeObjectState
): {
  readonly promptLabel: string;
  readonly mobileLabel: string;
  readonly mode: 'direct' | 'inspect';
} {
  switch (kind) {
    case 'lamp':
      return {
        promptLabel: state.isOn ? 'Switch off lamp' : 'Switch on lamp',
        mobileLabel: state.isOn ? 'LAMP OFF' : 'LAMP ON',
        mode: 'direct',
      };
    case 'wardrobe':
      return {
        promptLabel: state.isOpen ? 'Close wardrobe' : 'Open wardrobe',
        mobileLabel: state.isOpen ? 'CLOSE' : 'OPEN',
        mode: 'direct',
      };
    case 'door':
      return {
        promptLabel: state.isOpen ? 'Close door' : 'Open door',
        mobileLabel: state.isOpen ? 'CLOSE' : 'OPEN',
        mode: 'direct',
      };
    case 'bed':
      return {
        promptLabel: state.pillowLifted ? 'Replace pillow' : 'Lift pillow',
        mobileLabel: state.pillowLifted ? 'REPLACE' : 'PILLOW',
        mode: 'direct',
      };
    case 'television':
      return {
        promptLabel: state.isOn ? 'Inspect television' : 'Turn on television',
        mobileLabel: 'TV',
        mode: 'inspect',
      };
    case 'wall_clock':
      return {
        promptLabel: 'Inspect clock',
        mobileLabel: 'CLOCK',
        mode: 'inspect',
      };
    case 'mirror':
      return {
        promptLabel: 'Observe mirror',
        mobileLabel: 'MIRROR',
        mode: 'inspect',
      };
    case 'window':
      return {
        promptLabel: 'Inspect window',
        mobileLabel: 'WINDOW',
        mode: 'inspect',
      };
    case 'desk':
      return {
        promptLabel: 'Inspect desk',
        mobileLabel: 'DESK',
        mode: 'inspect',
      };
    default:
      return {
        promptLabel: 'Inspect',
        mobileLabel: 'Interact',
        mode: 'inspect',
      };
  }
}

/**
 * Lists available actions inside the lightweight inspection interface.
 */
export function getInspectionActions(
  kind: RoomObjectKind,
  state: RuntimeObjectState,
  endlessPage = false
): readonly ObjectActionDefinition[] {
  switch (kind) {
    case 'television':
      return [
        {
          id: 'power_toggle',
          label: state.isOn ? 'Turn off' : 'Turn on',
          shortLabel: state.isOn ? 'Power Off' : 'Power On',
          enabled: true,
        },
        {
          id: 'next_channel',
          label: 'Change channel',
          shortLabel: 'Next Channel',
          enabled: state.isOn,
        },
      ];
    case 'window':
      return [
        {
          id: 'toggle_curtains',
          label: state.curtainsOpen ? 'Draw curtains' : 'Open curtains',
          shortLabel: state.curtainsOpen ? 'Close Blinds' : 'Open Blinds',
          enabled: true,
        },
      ];
    case 'desk':
      return state.deskFocus === 'notebook'
        ? [
            {
              id: 'turn_page',
              label: 'Turn page',
              shortLabel: 'Turn Page',
              enabled:
                endlessPage ||
                (state.deskNotebookPage ?? 1) < NOTEBOOK_SPREAD_COUNT,
            },
            {
              id: 'close_notebook',
              label: 'Close notebook',
              shortLabel: 'Close Book',
              enabled: true,
            },
          ]
        : [
            {
              id: 'inspect_notebook',
              label: 'Inspect notebook',
              shortLabel: 'Notebook',
              enabled: true,
            },
            {
              id: 'inspect_mug',
              label: 'Inspect ceramic mug',
              shortLabel: 'Mug',
              enabled: true,
            },
          ];
    case 'bed':
      return [
        {
          id: 'primary',
          label: state.pillowLifted ? 'Replace pillow' : 'Lift pillow',
          shortLabel: state.pillowLifted ? 'Replace Pillow' : 'Lift Pillow',
          enabled: true,
        },
      ];
    case 'mirror':
      return [
        {
          id: 'observe_reflection',
          label: 'Observe reflection',
          shortLabel: 'Observe',
          enabled: true,
        },
      ];
    case 'wall_clock':
      return [
        {
          id: 'check_time',
          label: 'Check hands',
          shortLabel: 'Check Time',
          enabled: true,
        },
      ];
    default:
      return [];
  }
}

/**
 * Generates concise, factual, observational text reflecting current normal state
 * plus any visible anomaly overrides (without revealing anomaly names/classifications).
 */
export function describeObjectState(
  kind: RoomObjectKind,
  state: RuntimeObjectState,
  clock: ClockReading,
  overrides?: AnomalyVisualOverrides
): string {
  switch (kind) {
    case 'lamp':
      return state.isOn
        ? 'Table lamp is switched on, casting a warm glow.'
        : 'Table lamp is switched off.';
    case 'television':
      if (!state.isOn) {
        return 'The television is powered off. Dark reflective screen.';
      }
      if (state.channel === 'channel-zero') {
        return 'Channel 0 — A view of the room.';
      }
      return `Powered on — Channel ${channelNumber(state.channel)}: ${channelLabel(state.channel)}.`;
    case 'wall_clock':
      return `Wall clock reads ${clock.formatted}.`;
    case 'wardrobe':
      if (!state.isOpen) {
        return 'Tall wooden wardrobe. Doors are shut.';
      }
      return 'Wardrobe doors are open.';
    case 'door':
      if (!state.isOpen) {
        return 'Bedroom door is closed.';
      }
      return 'Bedroom door is open.';
    case 'window':
      if (!state.curtainsOpen) {
        return 'Blinds are drawn across the window.';
      }
      return 'Daylight filters through the two window panes.';
    case 'mirror':
      return 'A mirror mounted on the wall.';
    case 'bed':
      if (state.pillowLifted && overrides?.pillowNote?.visible) {
        return `Pillow lifted aside. A folded note underneath reads: "${overrides.pillowNote.text}"`;
      }
      return state.pillowLifted
        ? 'Pillow is lifted aside.'
        : 'Single bed with a pillow and folded blanket.';
    case 'desk': {
      const page = state.deskNotebookPage ?? 1;
      if (state.deskFocus === 'notebook') {
        const spread = getDeskNotebookSpread(page, overrides);
        if (!overrides?.deskEndlessPageActive && page >= NOTEBOOK_SPREAD_COUNT)
          return `Last pages, ${spread.leftNumber} and ${spread.rightNumber}. Close the book to start again.`;
        return `Open notebook, pages ${spread.leftNumber} and ${spread.rightNumber}. Turn a page or close the book.`;
      }
      if (state.deskFocus === 'mug') {
        return 'A ceramic mug sits on the desk.';
      }
      return 'Wooden desk beneath the window holding a notebook and a ceramic mug.';
    }
    default:
      return 'An ordinary bedroom fixture.';
  }
}

export function channelNumber(channel: TelevisionChannel): number {
  if (channel === 'channel-zero') return 0;
  const idx = TV_CHANNELS.indexOf(channel);
  return idx >= 0 ? idx + 1 : 1;
}

export function channelLabel(channel: TelevisionChannel): string {
  switch (channel) {
    case 'room':
      return 'Room Camera';
    case 'weather':
      return 'Weather & Horizon';
    case 'abstract':
      return 'Geometric Broadcast';
    case 'test-pattern':
      return 'Color Test Bars';
    case 'channel-zero':
      return 'Unlisted Feed';
  }
}

/**
 * Applies a pure state transition to an object inside the session store.
 */
export function applyObjectAction(
  store: SessionObjectStateStore,
  room: RoomDefinition,
  objectId: string,
  actionId: string,
  clock: ClockReading,
  options?: {
    readonly tvHiddenChannelUnlocked?: boolean;
    readonly endlessPage?: boolean;
  }
): ObjectActionOutcome | null {
  const def = room.objects.find((o) => o.id === objectId);
  if (def === undefined) {
    return null;
  }

  const prev = store.getState(objectId);
  let next: RuntimeObjectState = prev;
  let actionLabel: string;
  let audioCue: AudioCueType | null = null;
  let opensInspection = false;

  switch (def.kind) {
    case 'lamp': {
      const nextOn = !prev.isOn;
      next = {
        ...prev,
        isOn: nextOn,
        interactionCount: prev.interactionCount + 1,
      };
      actionLabel = nextOn ? 'Switched on' : 'Switched off';
      audioCue = 'lamp-switch';
      break;
    }
    case 'wardrobe': {
      const nextOpen = !prev.isOpen;
      next = {
        ...prev,
        isOpen: nextOpen,
        interactionCount: prev.interactionCount + 1,
      };
      actionLabel = nextOpen ? 'Opened wardrobe' : 'Closed wardrobe';
      audioCue = nextOpen ? 'wardrobe-open' : 'wardrobe-close';
      break;
    }
    case 'door': {
      const nextOpen = !prev.isOpen;
      next = {
        ...prev,
        isOpen: nextOpen,
        interactionCount: prev.interactionCount + 1,
      };
      actionLabel = nextOpen ? 'Opened door' : 'Closed door';
      audioCue = nextOpen ? 'door-open' : 'door-close';
      break;
    }
    case 'bed': {
      if (actionId === 'inspect_note') {
        opensInspection = true;
        next = {
          ...prev,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = 'Read note under pillow';
      } else {
        const nextLifted = !prev.pillowLifted;
        next = {
          ...prev,
          pillowLifted: nextLifted,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = nextLifted ? 'Lifted pillow' : 'Replaced pillow';
        audioCue = 'pillow-move';
      }
      break;
    }
    case 'television': {
      if (actionId === 'primary' && !prev.isOn) {
        next = {
          ...prev,
          isOn: true,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = 'Powered on';
        audioCue = 'tv-power';
        opensInspection = true;
      } else if (actionId === 'power_toggle') {
        const nextOn = !prev.isOn;
        next = {
          ...prev,
          isOn: nextOn,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = nextOn ? 'Powered on' : 'Powered off';
        audioCue = 'tv-power';
      } else if (actionId === 'next_channel') {
        if (!prev.isOn) {
          return null;
        }
        const channels = options?.tvHiddenChannelUnlocked
          ? TV_CHANNELS_EXTENDED
          : TV_CHANNELS;
        const currIdx = channels.indexOf(prev.channel);
        const nextChannel =
          channels[(currIdx + 1) % channels.length] ?? 'weather';
        next = {
          ...prev,
          channel: nextChannel,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = `Channel ${channelNumber(nextChannel)} (${channelLabel(nextChannel)})`;
        audioCue = 'tv-channel';
      } else {
        opensInspection = true;
        actionLabel = 'Inspected television';
      }
      break;
    }
    case 'window': {
      if (actionId === 'toggle_curtains') {
        const nextOpen = !prev.curtainsOpen;
        next = {
          ...prev,
          curtainsOpen: nextOpen,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = nextOpen ? 'Opened blinds' : 'Drew blinds';
        audioCue = 'curtains';
      } else {
        opensInspection = true;
        actionLabel = 'Inspected window';
      }
      break;
    }
    case 'desk': {
      if (actionId === 'inspect_notebook') {
        next = {
          ...prev,
          deskFocus: 'notebook',
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = 'Checked notebook';
        audioCue = 'book-open';
      } else if (actionId === 'close_notebook') {
        next = {
          ...prev,
          deskFocus: 'overview',
          deskNotebookPage: 1,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = 'Closed notebook';
        audioCue = 'book-close';
      } else if (actionId === 'turn_page') {
        if (
          !options?.endlessPage &&
          (prev.deskNotebookPage ?? 1) >= NOTEBOOK_SPREAD_COUNT
        )
          return null;
        const nextPage = Math.min(
          NOTEBOOK_SPREAD_COUNT,
          (prev.deskNotebookPage ?? 1) + 1
        );
        next = {
          ...prev,
          deskFocus: 'notebook',
          deskNotebookPage: nextPage,
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = `Turned notebook page (${nextPage})`;
        audioCue = 'page-turn';
      } else if (actionId === 'inspect_mug') {
        next = {
          ...prev,
          deskFocus: 'mug',
          interactionCount: prev.interactionCount + 1,
        };
        actionLabel = 'Checked ceramic mug';
        audioCue = 'desk-inspect';
      } else {
        next = {
          ...prev,
          deskFocus: 'overview',
          deskNotebookPage: 1,
          interactionCount: prev.interactionCount + 1,
        };
        opensInspection = true;
        actionLabel = 'Inspected desk';
      }
      break;
    }
    case 'mirror': {
      opensInspection = actionId === 'primary';
      next = {
        ...prev,
        interactionCount: prev.interactionCount + 1,
      };
      actionLabel = 'Observed reflection';
      break;
    }
    case 'wall_clock': {
      opensInspection = actionId === 'primary';
      next = {
        ...prev,
        interactionCount: prev.interactionCount + 1,
      };
      actionLabel = `Checked clock (${clock.formatted})`;
      break;
    }
    default:
      return null;
  }

  store.setState(objectId, next);

  const stateChanged =
    prev.isOn !== next.isOn ||
    prev.isOpen !== next.isOpen ||
    prev.channel !== next.channel ||
    prev.pillowLifted !== next.pillowLifted ||
    prev.curtainsOpen !== next.curtainsOpen ||
    prev.deskFocus !== next.deskFocus ||
    (prev.deskNotebookPage ?? 1) !== (next.deskNotebookPage ?? 1);

  return {
    objectId,
    kind: def.kind,
    actionId,
    actionLabel,
    previousState: prev,
    nextState: next,
    stateChanged,
    summary: describeObjectState(def.kind, next, clock),
    audioCue,
    opensInspection,
  };
}
