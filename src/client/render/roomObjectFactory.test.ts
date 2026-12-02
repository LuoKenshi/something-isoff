import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AnomalyVisualOverrides } from '../core/anomalyTypes.ts';
import { BEDROOM_ROOM } from '../core/bedroomRoom.ts';
import {
  applyObjectAction,
  computeClockReading,
  DEFAULT_CLOCK_START_SECONDS,
  SessionObjectStateStore,
  TV_CHANNELS_EXTENDED,
} from '../core/objectState.ts';
import type { ProceduralGraphics } from './proceduralPrimitives.ts';
import {
  drawRoomObjectGraphics,
  drawTvChannelContent,
} from './roomObjectFactory.ts';

function createRecordingGraphics(): {
  readonly graphics: ProceduralGraphics;
  readonly getDrawCount: () => number;
} {
  let drawCount = 0;
  const graphics: ProceduralGraphics = {
    save() {},
    restore() {},
    translateCanvas() {},
    scaleCanvas() {},
    rotateCanvas() {},
    fillStyle() {
      drawCount += 1;
      return this;
    },
    lineStyle() {
      drawCount += 1;
      return this;
    },
    fillRect() {
      drawCount += 1;
      return this;
    },
    strokeRect() {
      drawCount += 1;
      return this;
    },
    fillRoundedRect() {
      drawCount += 1;
      return this;
    },
    fillCircle() {
      drawCount += 1;
      return this;
    },
    fillEllipse() {
      drawCount += 1;
      return this;
    },
    beginPath() {
      drawCount += 1;
      return this;
    },
    moveTo() {
      drawCount += 1;
      return this;
    },
    lineTo() {
      drawCount += 1;
      return this;
    },
    closePath() {
      drawCount += 1;
      return this;
    },
    fillPath() {
      drawCount += 1;
      return this;
    },
    strokePath() {
      drawCount += 1;
      return this;
    },
  };
  return { graphics, getDrawCount: () => drawCount };
}

function baseOverrides(
  patch?: Partial<AnomalyVisualOverrides>
): AnomalyVisualOverrides {
  return {
    clockDirection: 1,
    clockSpeed: 1,
    tvHiddenChannelUnlocked: false,
    tvChannelZeroActive: false,
    lampWrongShadowActive: false,
    lampShadowSourceId: null,
    wardrobeNestedDepth: 0,
    doorImpossibleView: false,
    windowInverted: false,
    pillowNote: null,
    deskArrangement: 0,
    chairPosition: null,
    timeInfectionTargetId: null,
    ...patch,
  };
}

void describe('roomObjectFactory procedural rendering', async () => {
  await it('renders all initial BEDROOM_ROOM objects cleanly without undefined references', () => {
    const store = new SessionObjectStateStore(BEDROOM_ROOM);

    for (const def of BEDROOM_ROOM.objects) {
      const rec = createRecordingGraphics();
      assert.doesNotThrow(() => {
        drawRoomObjectGraphics(rec.graphics, def, store.getState(def.id));
      });
      assert.ok(
        rec.getDrawCount() > 0,
        `expected ${def.id} (${def.kind}) to emit draw commands`
      );
    }
  });

  await it('renders television powered off and across all normal and Channel Zero feeds', () => {
    const tvDef = BEDROOM_ROOM.objects.find((o) => o.kind === 'television');
    assert.ok(tvDef !== undefined);
    const store = new SessionObjectStateStore(BEDROOM_ROOM);

    const offRec = createRecordingGraphics();
    drawRoomObjectGraphics(offRec.graphics, tvDef, store.getState(tvDef.id));
    assert.ok(offRec.getDrawCount() > 0);

    for (const channel of TV_CHANNELS_EXTENDED) {
      const onRec = createRecordingGraphics();
      drawRoomObjectGraphics(onRec.graphics, tvDef, {
        ...store.getState(tvDef.id),
        isOn: true,
        channel,
      });
      assert.ok(onRec.getDrawCount() > 0);

      const previewRec = createRecordingGraphics();
      drawTvChannelContent(previewRec.graphics, 0, 0, 156, 72, channel);
      assert.ok(previewRec.getDrawCount() > 0);
    }
  });

  await it('renders toggled object states and all Phase 3 anomaly overrides safely', () => {
    const store = new SessionObjectStateStore(BEDROOM_ROOM);
    const clock = computeClockReading(DEFAULT_CLOCK_START_SECONDS, 0);

    applyObjectAction(store, BEDROOM_ROOM, 'door', 'primary', clock);
    applyObjectAction(store, BEDROOM_ROOM, 'wardrobe', 'primary', clock);
    applyObjectAction(store, BEDROOM_ROOM, 'bed', 'primary', clock);
    applyObjectAction(store, BEDROOM_ROOM, 'window', 'toggle_curtains', clock);
    applyObjectAction(store, BEDROOM_ROOM, 'lamp', 'primary', clock);
    applyObjectAction(store, BEDROOM_ROOM, 'desk', 'inspect_notebook', clock);
    applyObjectAction(store, BEDROOM_ROOM, 'desk', 'inspect_mug', clock);

    const overrideVariants: readonly AnomalyVisualOverrides[] = [
      baseOverrides({
        doorImpossibleView: true,
        wardrobeNestedDepth: 2,
        windowInverted: true,
        pillowNote: {
          visible: true,
          text: 'Stop checking here.',
          cycleIndex: 1,
        },
        deskArrangement: 1,
      }),
      baseOverrides({
        wardrobeNestedDepth: 3,
        deskArrangement: 2,
        tvHiddenChannelUnlocked: true,
        tvChannelZeroActive: true,
        tvFeedOverride: 'frozen-room',
        tvFrozenSnapshot: {
          playerX: 458,
          playerY: 416,
          lampOn: true,
          wardrobeOpen: false,
        },
        clockSecondaryOffsetSeconds: 15900,
      }),
      baseOverrides({
        tvFeedOverride: 'missing-furniture',
        tvMissingFurnitureId: 'bed',
        tvStillBroadcastingActive: true,
      }),
      baseOverrides({
        lampUnpoweredGlow: true,
        lampLightPoolOpposite: true,
        lampLightPoolPosition: { x: 268, y: 404 },
        wardrobeInteriorMode: 'flooded',
        doorInteriorMode: 'other-world',
        doorOtherWorldVariant: 'ocean',
        windowMode: 'impossible-weather',
      }),
      baseOverrides({
        wardrobeInteriorMode: 'changing',
        wardrobeContentVariant: 1,
        doorInteriorMode: 'bedroom-altered',
        windowMode: 'inside-outside',
      }),
      baseOverrides({
        wardrobeInteriorMode: 'floating-clothes',
        doorInteriorMode: 'brick-wall',
        windowMode: 'following-moon',
        windowMoonNormX: 0.75,
      }),
      baseOverrides({
        bedUnderneathBumpActive: true,
        bedBumpPhase: 1.4,
        bedPillowFloating: true,
        bedImpossibleExtended: true,
        deskEndlessPageActive: true,
        deskRewritingText: 'Stop reading this.',
        deskMugTilted: true,
        chairFacingDir: 's',
        chairElevationOffset: 18,
      }),
      baseOverrides({
        deskMugCount: 4,
        chairFacingDir: 'w',
        chairEmptyHidden: true,
      }),
    ];

    const openStateRoom = new SessionObjectStateStore(BEDROOM_ROOM);
    openStateRoom.setState('wardrobe', {
      ...openStateRoom.getState('wardrobe'),
      isOpen: true,
    });
    openStateRoom.setState('door', {
      ...openStateRoom.getState('door'),
      isOpen: true,
    });
    openStateRoom.setState('window', {
      ...openStateRoom.getState('window'),
      curtainsOpen: true,
    });
    openStateRoom.setState('lamp', {
      ...openStateRoom.getState('lamp'),
      isOn: false,
    });

    for (const overrides of overrideVariants) {
      for (const def of BEDROOM_ROOM.objects) {
        for (const activeStore of [store, openStateRoom]) {
          const rec = createRecordingGraphics();
          drawRoomObjectGraphics(
            rec.graphics,
            def,
            activeStore.getState(def.id),
            overrides
          );
          assert.ok(rec.getDrawCount() > 0);
        }
      }
    }
  });
});
