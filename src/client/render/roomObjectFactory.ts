import type * as Phaser from 'phaser';
import type {
  AnomalyVisualOverrides,
  DoorInteriorMode,
  WardrobeInteriorMode,
  WindowVisualMode,
} from '../core/anomalyTypes.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import {
  computeClockReading,
  createDefaultObjectState,
  type ClockReading,
  type RuntimeObjectState,
  type TelevisionChannel,
} from '../core/objectState.ts';
import { PALETTE } from '../core/palette.ts';
import type { RoomObjectDefinition } from '../core/roomTypes.ts';
import {
  drawContactShadow,
  drawFurnitureLegs,
  drawObliqueBox,
  drawObliqueCylinder,
  drawVerticalPanel,
  ensureCachedTexture,
  type ProceduralGraphics,
} from './proceduralPrimitives.ts';

export type RenderedRoomObject = {
  readonly definition: RoomObjectDefinition;
  readonly visual: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image | null;
  readonly extraWorldObjects: readonly Phaser.GameObjects.GameObject[];
  setVisualAlpha: (alpha: number) => void;
  getState: () => RuntimeObjectState;
  applyRuntimeState: (
    nextState: RuntimeObjectState,
    animate?: boolean,
    overrides?: AnomalyVisualOverrides
  ) => void;
  setGroundPosition: (x: number, y: number) => void;
  updateDynamicVisuals: (
    clock: ClockReading,
    elapsedSeconds: number,
    overrides?: AnomalyVisualOverrides
  ) => void;
  updateDepth: (groundY?: number) => void;
  destroy: () => void;
};

/**
 * Builds and caches low-poly 2.5D textures for each room object definition and
 * manages stateful visual overlays (lamp glow, wrong shadow, clock hands, TV scanline).
 */
export function createRenderedRoomObject(
  scene: Phaser.Scene,
  roomId: string,
  definition: RoomObjectDefinition,
  initialState: RuntimeObjectState
): RenderedRoomObject {
  let currentState: RuntimeObjectState = initialState;
  let lastOverrideSignature = '';
  const textureKey = buildObjectTexture(
    scene,
    roomId,
    definition,
    currentState
  );

  const visual = scene.add
    .image(definition.groundPosition.x, definition.groundPosition.y, textureKey)
    .setOrigin(0.5, 1);

  if (definition.visualSize.elevation !== undefined) {
    visual.y -= definition.visualSize.elevation;
  }

  let shadow: Phaser.GameObjects.Image | null = null;
  if (definition.footprint !== null) {
    const shadowKey = buildFootprintShadowTexture(scene, roomId, definition);
    shadow = scene.add
      .image(
        definition.groundPosition.x + definition.footprint.offsetX,
        definition.groundPosition.y + definition.footprint.offsetY,
        shadowKey
      )
      .setOrigin(0.5, 0.5)
      .setDepth(
        computeRenderDepth(
          'shadow',
          definition.groundPosition.y,
          definition.depthOffset
        )
      );
  }

  const extraWorldObjects: Phaser.GameObjects.GameObject[] = [];

  // Lamp subtle local warm illumination overlay
  let lampGlow: Phaser.GameObjects.Image | null = null;
  if (definition.kind === 'lamp') {
    const glowKey = ensureLampGlowTexture(scene);
    const elevation = definition.visualSize.elevation ?? 0;
    lampGlow = scene.add
      .image(
        definition.groundPosition.x,
        definition.groundPosition.y - elevation - 16,
        glowKey
      )
      .setOrigin(0.5, 0.5)
      .setDepth(computeRenderDepth('foreground', 0, 20))
      .setAlpha(currentState.isOn ? 1 : 0);
    extraWorldObjects.push(lampGlow);
  }

  // Wall clock rotatable hands (zero texture regeneration per frame)
  let clockHourHand: Phaser.GameObjects.Rectangle | null = null;
  let clockMinuteHand: Phaser.GameObjects.Rectangle | null = null;
  let clockSecondHand: Phaser.GameObjects.Rectangle | null = null;
  let clockAltHourHand: Phaser.GameObjects.Rectangle | null = null;
  let clockAltMinuteHand: Phaser.GameObjects.Rectangle | null = null;
  if (definition.kind === 'wall_clock') {
    const elevation = definition.visualSize.elevation ?? 0;
    const cx = definition.groundPosition.x;
    const cy =
      definition.groundPosition.y -
      elevation -
      definition.visualSize.height / 2;
    const baseDepth = computeRenderDepth(
      definition.layer,
      definition.groundPosition.y,
      definition.depthOffset
    );

    clockHourHand = scene.add
      .rectangle(cx, cy, 2, 7, PALETTE.darkDetailDeep)
      .setOrigin(0.5, 0.85)
      .setDepth(baseDepth + 0.1);
    clockMinuteHand = scene.add
      .rectangle(cx, cy, 1.5, 10, PALETTE.darkDetail)
      .setOrigin(0.5, 0.85)
      .setDepth(baseDepth + 0.2);
    clockSecondHand = scene.add
      .rectangle(cx, cy, 1, 11, PALETTE.playerAccent)
      .setOrigin(0.5, 0.85)
      .setDepth(baseDepth + 0.3);
    clockAltHourHand = scene.add
      .rectangle(cx, cy, 2, 7, 0xb85450)
      .setOrigin(0.5, 0.85)
      .setDepth(baseDepth + 0.25)
      .setVisible(false);
    clockAltMinuteHand = scene.add
      .rectangle(cx, cy, 1.5, 10, 0xb85450)
      .setOrigin(0.5, 0.85)
      .setDepth(baseDepth + 0.26)
      .setVisible(false);
    const clockCenterDot = scene.add
      .circle(cx, cy, 2, PALETTE.playerAccent)
      .setDepth(baseDepth + 0.4);

    extraWorldObjects.push(
      clockHourHand,
      clockMinuteHand,
      clockSecondHand,
      clockAltHourHand,
      clockAltMinuteHand,
      clockCenterDot
    );
  }

  // Television subtle animated broadcast scan bar when powered on
  let tvScanBar: Phaser.GameObjects.Rectangle | null = null;
  let tvScreenTopY = 0;
  let tvScreenHeight = 28;
  if (definition.kind === 'television') {
    const texTopY = definition.groundPosition.y - definition.visualSize.height;
    tvScreenTopY = texTopY + (definition.visualSize.height - 10 - 72);
    tvScreenHeight = 28;
    tvScanBar = scene.add
      .rectangle(
        definition.groundPosition.x - 5,
        tvScreenTopY + 4,
        definition.visualSize.width - 52,
        2,
        0xffffff,
        0.16
      )
      .setOrigin(0.5, 0.5)
      .setDepth(
        computeRenderDepth(
          definition.layer,
          definition.groundPosition.y,
          definition.depthOffset + 0.5
        )
      )
      .setVisible(currentState.isOn);
    extraWorldObjects.push(tvScanBar);
  }

  // Impossible shadow overlay (A04) attached to Chair pointing toward Lamp
  let wrongShadowGraphic: Phaser.GameObjects.Graphics | null = null;
  if (definition.kind === 'chair') {
    wrongShadowGraphic = scene.add
      .graphics()
      .setDepth(computeRenderDepth('shadow', definition.groundPosition.y, 2))
      .setVisible(false);
    extraWorldObjects.push(wrongShadowGraphic);
  }

  // Anomalous displaced / player-tracking light pool (A24, A25) attached to Lamp
  let lampFloorPoolGraphic: Phaser.GameObjects.Graphics | null = null;
  if (definition.kind === 'lamp') {
    lampFloorPoolGraphic = scene.add
      .graphics()
      .setDepth(computeRenderDepth('floor', 0, 2))
      .setVisible(false);
    extraWorldObjects.push(lampFloorPoolGraphic);
  }

  // Anomalous stretched footboard/mattress extension (A38) extending below bed footprint without trapping player
  let bedExtensionGraphic: Phaser.GameObjects.Graphics | null = null;
  if (definition.kind === 'bed') {
    bedExtensionGraphic = scene.add
      .graphics()
      .setDepth(
        computeRenderDepth(
          definition.layer,
          definition.groundPosition.y + 44,
          definition.depthOffset - 0.5
        )
      )
      .setVisible(false);
    extraWorldObjects.push(bedExtensionGraphic);
  }

  let currentGroundX = definition.groundPosition.x;
  let currentGroundY = definition.groundPosition.y;

  const updateDepth = (groundY = currentGroundY): void => {
    visual.setDepth(
      computeRenderDepth(definition.layer, groundY, definition.depthOffset)
    );
    if (shadow !== null) {
      shadow.setDepth(
        computeRenderDepth('shadow', groundY, definition.depthOffset)
      );
    }
    if (tvScanBar !== null) {
      tvScanBar.setDepth(
        computeRenderDepth(
          definition.layer,
          groundY,
          definition.depthOffset + 0.5
        )
      );
    }
  };

  updateDepth(definition.groundPosition.y);

  const setGroundPosition = (x: number, y: number): void => {
    currentGroundX = x;
    currentGroundY = y;
    visual.setPosition(
      x,
      definition.visualSize.elevation !== undefined
        ? y - definition.visualSize.elevation
        : y
    );
    if (shadow !== null && definition.footprint !== null) {
      shadow.setPosition(
        x + definition.footprint.offsetX,
        y + definition.footprint.offsetY
      );
    }
    updateDepth(y);
  };

  const applyRuntimeState = (
    nextState: RuntimeObjectState,
    animate = true,
    overrides?: AnomalyVisualOverrides
  ): void => {
    const prev = currentState;
    currentState = nextState;

    const nextKey = buildObjectTexture(
      scene,
      roomId,
      definition,
      currentState,
      overrides
    );
    visual.setTexture(nextKey);

    if (lampGlow !== null && prev.isOn !== nextState.isOn) {
      scene.tweens.killTweensOf(lampGlow);
      const targetAlpha =
        nextState.isOn || Boolean(overrides?.lampUnpoweredGlow)
          ? overrides?.lampLightPoolOpposite
            ? 0.16
            : 1
          : 0;
      if (animate) {
        scene.tweens.add({
          targets: lampGlow,
          alpha: targetAlpha,
          duration: 180,
          ease: 'Sine.easeOut',
        });
      } else {
        lampGlow.setAlpha(targetAlpha);
      }
    }

    if (tvScanBar !== null) {
      tvScanBar.setVisible(nextState.isOn);
    }

    if (
      animate &&
      (prev.isOpen !== nextState.isOpen ||
        prev.pillowLifted !== nextState.pillowLifted ||
        prev.curtainsOpen !== nextState.curtainsOpen)
    ) {
      scene.tweens.killTweensOf(visual);
      visual.setScale(0.97, 0.99);
      scene.tweens.add({
        targets: visual,
        scaleX: 1,
        scaleY: 1,
        duration: 150,
        ease: 'Quad.easeOut',
      });
    }
  };

  const updateDynamicVisuals = (
    clock: ClockReading,
    elapsedSeconds: number,
    overrides?: AnomalyVisualOverrides
  ): void => {
    if (overrides !== undefined) {
      const sig = computeRelevantOverrideSignature(definition.kind, overrides);
      if (sig !== lastOverrideSignature) {
        lastOverrideSignature = sig;
        const nextKey = buildObjectTexture(
          scene,
          roomId,
          definition,
          currentState,
          overrides
        );
        visual.setTexture(nextKey);
      }
    }

    if (lampGlow !== null) {
      const shouldGlow =
        currentState.isOn || Boolean(overrides?.lampUnpoweredGlow);
      const targetGlowAlpha = shouldGlow
        ? overrides?.lampLightPoolOpposite
          ? 0.16
          : 1
        : 0;
      if (!scene.tweens.isTweening(lampGlow)) {
        lampGlow.setAlpha(targetGlowAlpha);
      }
    }

    if (lampFloorPoolGraphic !== null) {
      const poolPos = overrides?.lampLightPoolPosition ?? null;
      const showPool =
        poolPos !== null &&
        (Boolean(overrides?.lampLightPoolOpposite) ||
          Boolean(overrides?.lampLightPoolFollowing));
      lampFloorPoolGraphic.setVisible(showPool);
      if (showPool) {
        lampFloorPoolGraphic.clear();
        lampFloorPoolGraphic.fillStyle(PALETTE.lampGlow, 0.22);
        lampFloorPoolGraphic.fillEllipse(poolPos.x, poolPos.y, 124, 62);
        lampFloorPoolGraphic.fillStyle(PALETTE.lampGlow, 0.28);
        lampFloorPoolGraphic.fillEllipse(poolPos.x, poolPos.y, 76, 38);
        lampFloorPoolGraphic.fillStyle(0xfff4cf, 0.24);
        lampFloorPoolGraphic.fillEllipse(poolPos.x, poolPos.y, 38, 18);
      }
    }

    if (wrongShadowGraphic !== null) {
      const active = Boolean(overrides?.lampWrongShadowActive);
      wrongShadowGraphic.setVisible(active);
      if (active) {
        wrongShadowGraphic.clear();
        wrongShadowGraphic.fillStyle(PALETTE.contactShadow, 0.34);
        wrongShadowGraphic.beginPath();
        wrongShadowGraphic.moveTo(currentGroundX - 10, currentGroundY - 12);
        wrongShadowGraphic.lineTo(currentGroundX + 16, currentGroundY - 4);
        wrongShadowGraphic.lineTo(634, 240);
        wrongShadowGraphic.lineTo(626, 230);
        wrongShadowGraphic.closePath();
        wrongShadowGraphic.fillPath();
      }
    }

    if (definition.kind === 'chair') {
      const hidden = Boolean(overrides?.chairEmptyHidden);
      visual.setVisible(!hidden);
      shadow?.setVisible(!hidden);
      const liftY = overrides?.chairElevationOffset ?? 0;
      const baseY =
        currentGroundY - (definition.visualSize.elevation ?? 0) - liftY;
      visual.setY(baseY);
    }

    if (bedExtensionGraphic !== null) {
      const extActive = Boolean(overrides?.bedImpossibleExtended);
      bedExtensionGraphic.setVisible(extActive);
      if (extActive) {
        bedExtensionGraphic.clear();
        const bx = currentGroundX - definition.visualSize.width / 2;
        const by = currentGroundY - 12;
        const bw = definition.visualSize.width;
        bedExtensionGraphic.fillStyle(PALETTE.contactShadow, 0.25);
        bedExtensionGraphic.fillEllipse(currentGroundX, by + 48, bw - 8, 18);
        bedExtensionGraphic.fillStyle(PALETTE.woodFront, 1);
        bedExtensionGraphic.fillRect(bx + 4, by + 34, bw - 8, 12);
        bedExtensionGraphic.fillStyle(PALETTE.woodTop, 1);
        bedExtensionGraphic.fillRect(bx, by + 28, bw, 8);
        bedExtensionGraphic.fillStyle(PALETTE.fabricFront, 1);
        bedExtensionGraphic.fillRect(bx + 4, by, bw - 8, 30);
        bedExtensionGraphic.fillStyle(PALETTE.fabricTop, 1);
        bedExtensionGraphic.fillRect(bx + 6, by - 4, bw - 12, 20);
      }
    }

    if (
      clockHourHand !== null &&
      clockMinuteHand !== null &&
      clockSecondHand !== null
    ) {
      const secAngle = (clock.seconds / 60) * Math.PI * 2;
      const minAngle =
        ((clock.minutes + clock.seconds / 60) / 60) * Math.PI * 2;
      const hourAngle =
        (((clock.hours12 % 12) + clock.minutes / 60) / 12) * Math.PI * 2;

      clockHourHand.setRotation(hourAngle);
      clockMinuteHand.setRotation(minAngle);
      clockSecondHand.setRotation(secAngle);

      if (clockAltHourHand !== null && clockAltMinuteHand !== null) {
        const altOffset = overrides?.clockSecondaryOffsetSeconds;
        if (altOffset !== undefined) {
          const altClock = computeClockReading(
            clock.totalSeconds + altOffset,
            0
          );
          const altMinAngle =
            ((altClock.minutes + altClock.seconds / 60) / 60) * Math.PI * 2;
          const altHourAngle =
            (((altClock.hours12 % 12) + altClock.minutes / 60) / 12) *
            Math.PI *
            2;
          clockAltHourHand.setRotation(altHourAngle).setVisible(true);
          clockAltMinuteHand.setRotation(altMinAngle).setVisible(true);
        } else {
          clockAltHourHand.setVisible(false);
          clockAltMinuteHand.setVisible(false);
        }
      }
    }

    const tvVisible =
      currentState.isOn || Boolean(overrides?.tvStillBroadcastingActive);
    if (tvScanBar !== null) {
      tvScanBar.setVisible(tvVisible);
      if (tvVisible) {
        const progress = (elapsedSeconds * 0.55) % 1;
        tvScanBar.setY(tvScreenTopY + 2 + progress * (tvScreenHeight - 4));
        tvScanBar.setAlpha(visual.alpha * 0.16);
      }
    }
  };

  return {
    definition,
    visual,
    shadow,
    extraWorldObjects,
    setVisualAlpha: (alpha: number) => {
      visual.setAlpha(alpha);
      if (tvScanBar !== null) {
        tvScanBar.setAlpha(alpha * 0.16);
      }
    },
    getState: () => currentState,
    applyRuntimeState,
    setGroundPosition,
    updateDynamicVisuals,
    updateDepth,
    destroy: () => {
      scene.tweens.killTweensOf(visual);
      if (lampGlow !== null) {
        scene.tweens.killTweensOf(lampGlow);
      }
      visual.destroy();
      shadow?.destroy();
      for (const extra of extraWorldObjects) {
        extra.destroy();
      }
    },
  };
}

function ensureLampGlowTexture(scene: Phaser.Scene): string {
  const key = 'fx:lamp-warm-glow';
  return ensureCachedTexture(scene, key, 148, 128, (g) => {
    g.fillStyle(PALETTE.lampGlow, 0.07);
    g.fillEllipse(74, 64, 144, 124);
    g.fillStyle(PALETTE.lampGlow, 0.11);
    g.fillEllipse(74, 64, 96, 82);
    g.fillStyle(PALETTE.lampGlow, 0.16);
    g.fillEllipse(74, 64, 48, 40);
  });
}

function buildFootprintShadowTexture(
  scene: Phaser.Scene,
  roomId: string,
  definition: RoomObjectDefinition
): string {
  const fp = definition.footprint;
  if (fp === null) {
    return '';
  }
  const w = fp.width + 18;
  const h = fp.height + 14;
  const key = `shadow:${roomId}:${definition.id}`;

  return ensureCachedTexture(scene, key, w, h, (g) => {
    drawContactShadow(g, w / 2, h / 2, fp.width + 12, fp.height + 8, 0.25);
  });
}

function computeRelevantOverrideSignature(
  kind: RoomObjectDefinition['kind'],
  overrides: AnomalyVisualOverrides
): string {
  switch (kind) {
    case 'door':
      return `door:${String(overrides.doorImpossibleView)}:${overrides.doorInteriorMode ?? 'none'}:${overrides.doorOtherWorldVariant ?? 'ocean'}`;
    case 'window': {
      const moonBucket =
        overrides.windowMode === 'following-moon'
          ? Math.round((overrides.windowMoonNormX ?? 0.5) * 10)
          : -1;
      return `win:${String(overrides.windowInverted)}:${overrides.windowMode ?? 'none'}:${moonBucket}`;
    }
    case 'wardrobe':
      return `ward:${overrides.wardrobeNestedDepth}:${overrides.wardrobeInteriorMode ?? 'none'}:${overrides.wardrobeContentVariant ?? 0}`;
    case 'lamp':
      return `lamp:${String(Boolean(overrides.lampUnpoweredGlow))}:${String(Boolean(overrides.lampLightPoolOpposite))}`;
    case 'bed': {
      const bumpFrame = overrides.bedUnderneathBumpActive
        ? Math.floor((overrides.bedBumpPhase ?? 0) * 2) % 4
        : -1;
      return `bed:${String(overrides.pillowNote?.visible ?? false)}:${overrides.pillowNote?.cycleIndex ?? -1}:${bumpFrame}:${String(Boolean(overrides.bedPillowFloating))}`;
    }
    case 'desk':
      return `desk:${overrides.deskArrangement}:${String(Boolean(overrides.deskEndlessPageActive))}:${overrides.deskRewritingText ? 1 : 0}:${String(Boolean(overrides.deskMugTilted))}:${overrides.deskMugCount ?? 1}`;
    case 'chair':
      return `chair:${overrides.chairFacingDir ?? 'n'}`;
    case 'television': {
      const snap = overrides.tvFrozenSnapshot;
      const snapKey =
        snap !== undefined
          ? `${Math.round(snap.playerX)},${Math.round(snap.playerY)},${String(snap.lampOn)},${String(snap.wardrobeOpen)}`
          : 'none';
      return `tv:${overrides.tvFeedOverride ?? 'none'}:${overrides.tvMissingFurnitureId ?? 'none'}:${String(Boolean(overrides.tvStillBroadcastingActive))}:${snapKey}`;
    }
    default:
      return '';
  }
}

function buildObjectTexture(
  scene: Phaser.Scene,
  roomId: string,
  definition: RoomObjectDefinition,
  state: RuntimeObjectState,
  overrides?: AnomalyVisualOverrides
): string {
  const w = definition.visualSize.width;
  const h = definition.visualSize.height;
  const overrideTag =
    overrides !== undefined
      ? computeRelevantOverrideSignature(definition.kind, overrides)
      : '';
  const stateTag = [
    state.variant,
    state.isOn ? 'on' : 'off',
    state.isOpen ? 'open' : 'closed',
    state.channel,
    state.pillowLifted ? 'lifted' : 'placed',
    state.curtainsOpen ? 'curtain-open' : 'curtain-closed',
    state.deskFocus,
    overrideTag,
  ].join(':');
  const key = `obj:${roomId}:${definition.id}:${stateTag}`;

  return ensureCachedTexture(scene, key, w, h, (g) => {
    drawRoomObjectGraphics(g, definition, state, overrides);
  });
}

/**
 * Pure procedural texture-drawing dispatcher executed during room creation,
 * state updates, and anomaly overrides. Separated from texture caching so
 * automated tests can execute all object and channel drawing branches in Node.
 */
export function drawRoomObjectGraphics(
  g: ProceduralGraphics,
  definition: RoomObjectDefinition,
  state: RuntimeObjectState,
  overrides?: AnomalyVisualOverrides
): void {
  const w = definition.visualSize.width;
  const h = definition.visualSize.height;

  switch (definition.kind) {
    case 'rug':
      drawRug(g, w, h);
      break;
    case 'door':
      drawDoor(
        g,
        w,
        h,
        state.isOpen,
        overrides?.doorInteriorMode ??
          (overrides?.doorImpossibleView ? 'bedroom-loop' : undefined),
        overrides?.doorOtherWorldVariant ?? 'ocean'
      );
      break;
    case 'window':
      drawWindow(
        g,
        w,
        h,
        state.curtainsOpen,
        overrides?.windowMode ??
          (overrides?.windowInverted ? 'inverted' : undefined),
        overrides?.windowMoonNormX ?? 0.5
      );
      break;
    case 'wall_clock':
      drawWallClockFace(g, w, h);
      break;
    case 'mirror':
      drawMirror(g, w, h);
      break;
    case 'wardrobe':
      drawWardrobe(
        g,
        w,
        h,
        state.isOpen,
        overrides?.wardrobeNestedDepth ?? 0,
        overrides?.wardrobeInteriorMode,
        overrides?.wardrobeContentVariant ?? 0
      );
      break;
    case 'bed':
      drawBed(
        g,
        w,
        h,
        state.pillowLifted,
        Boolean(overrides?.pillowNote?.visible),
        overrides
      );
      break;
    case 'bedside_table':
      drawBedsideTable(g, w, h);
      break;
    case 'lamp':
      drawLamp(g, w, h, state.isOn, Boolean(overrides?.lampUnpoweredGlow));
      break;
    case 'desk':
      drawDesk(
        g,
        w,
        h,
        state.deskFocus,
        overrides?.deskArrangement ?? 0,
        overrides
      );
      break;
    case 'chair':
      drawChair(g, w, h, overrides?.chairFacingDir ?? 'n');
      break;
    case 'television':
      drawTelevision(g, w, h, state.isOn, state.channel, overrides);
      break;
  }
}

function drawRug(g: ProceduralGraphics, w: number, h: number): void {
  g.fillStyle(PALETTE.contactShadow, 0.16);
  g.fillRoundedRect(3, 4, w - 4, h - 4, 6);

  g.fillStyle(PALETTE.rugOuter, 1);
  g.fillRoundedRect(0, 0, w - 4, h - 4, 5);

  g.fillStyle(PALETTE.rugInner, 1);
  g.fillRect(14, 12, w - 32, h - 28);

  const cx = (w - 4) / 2;
  const cy = (h - 4) / 2;
  g.fillStyle(PALETTE.rugBorder, 0.65);
  g.beginPath();
  g.moveTo(cx, cy - 26);
  g.lineTo(cx + 42, cy);
  g.lineTo(cx, cy + 26);
  g.lineTo(cx - 42, cy);
  g.closePath();
  g.fillPath();

  g.fillStyle(PALETTE.floorPlankHighlight, 0.85);
  for (let y = 10; y < h - 14; y += 10) {
    g.fillRect(0, y, 4, 5);
    g.fillRect(w - 8, y, 4, 5);
  }
}

function drawDoor(
  g: ProceduralGraphics,
  w: number,
  h: number,
  isOpen: boolean,
  interiorMode: DoorInteriorMode | undefined,
  otherWorldVariant: 'ocean' | 'void'
): void {
  g.fillStyle(PALETTE.woodDark, 1);
  g.fillRect(2, 2, w - 4, h - 2);

  if (isOpen) {
    const ix = 8;
    const iy = 8;
    const iw = w - 16;
    const ih = h - 10;

    if (interiorMode === 'bedroom-loop') {
      // A06: Miniature procedural view back into the same bedroom
      g.fillStyle(PALETTE.wallMain, 1);
      g.fillRect(ix, iy, iw, Math.round(ih * 0.42));
      g.fillStyle(PALETTE.floorBase, 1);
      g.fillRect(ix, iy + Math.round(ih * 0.42), iw, Math.round(ih * 0.58));
      g.fillStyle(PALETTE.windowGlassBright, 1);
      g.fillRect(ix + 16, iy + 10, 18, 12);
      g.fillStyle(PALETTE.rugOuter, 1);
      g.fillRect(ix + 18, iy + 54, 24, 16);
      g.fillStyle(PALETTE.fabricFront, 1);
      g.fillRect(ix + 38, iy + 36, 12, 22);
      g.fillStyle(PALETTE.woodFront, 1);
      g.fillRect(ix + 10, iy + 36, 8, 18);
      g.fillStyle(PALETTE.playerCoat, 1);
      g.fillRect(ix + 27, iy + 50, 5, 10);
      g.fillStyle(PALETTE.playerAccent, 1);
      g.fillRect(ix + 27, iy + 48, 5, 2);
    } else if (interiorMode === 'other-world') {
      // A29: Starry expanse over dark ocean or twilight void
      g.fillStyle(otherWorldVariant === 'void' ? 0x0b0a18 : 0x0d1b33, 1);
      g.fillRect(ix, iy, iw, ih);
      g.fillStyle(0xe8eefc, 0.9);
      g.fillCircle(ix + iw - 12, iy + 14, 5);
      const starCoords: readonly (readonly [number, number])[] = [
        [10, 12],
        [22, 20],
        [34, 10],
        [16, 30],
        [28, 28],
        [38, 22],
      ];
      for (const [sx, sy] of starCoords) {
        g.fillStyle(0xffffff, 0.85);
        g.fillRect(ix + sx, iy + sy, 2, 2);
      }
      if (otherWorldVariant === 'ocean') {
        g.fillStyle(0x163859, 1);
        g.fillRect(ix, iy + Math.round(ih * 0.58), iw, Math.round(ih * 0.42));
        g.fillStyle(0x88b4e3, 0.45);
        g.fillRect(ix + 6, iy + Math.round(ih * 0.65), iw - 16, 2);
        g.fillRect(ix + 12, iy + Math.round(ih * 0.76), iw - 24, 2);
      }
    } else if (interiorMode === 'bedroom-altered') {
      // A30: Rearranged / wrong bedroom layout (bed moved left, wardrobe swapped right, deep crimson rug)
      g.fillStyle(0x7c868d, 1);
      g.fillRect(ix, iy, iw, Math.round(ih * 0.44));
      g.fillStyle(0x9b7e62, 1);
      g.fillRect(ix, iy + Math.round(ih * 0.44), iw, Math.round(ih * 0.56));
      // Mirror-swapped dark crimson rug and swapped furniture positions
      g.fillStyle(0x8f4345, 1);
      g.fillRect(ix + 14, iy + 52, 24, 16);
      g.fillStyle(PALETTE.fabricFront, 1);
      g.fillRect(ix + 6, iy + 36, 14, 24);
      g.fillStyle(PALETTE.woodDark, 1);
      g.fillRect(ix + 36, iy + 26, 12, 24);
      g.fillStyle(PALETTE.pillow, 1);
      g.fillRect(ix + 8, iy + 38, 8, 5);
    } else if (interiorMode === 'brick-wall') {
      // A31: Solid mortared brick wall flush directly behind open door
      g.fillStyle(0x6d635d, 1);
      g.fillRect(ix, iy, iw, ih);
      const brickH = 10;
      const rows = Math.floor(ih / brickH);
      for (let r = 0; r < rows; r += 1) {
        const y = iy + r * brickH;
        const offset = r % 2 === 0 ? 0 : 8;
        g.fillStyle(0x884c44, 0.92);
        for (let bx = ix + offset - 8; bx < ix + iw; bx += 16) {
          const rx = Math.max(ix + 1, bx + 1);
          const rw = Math.min(ix + iw - rx - 1, 14);
          if (rw > 2) {
            g.fillRect(rx, y + 1, rw, brickH - 2);
          }
        }
      }
    } else {
      g.fillStyle(0x282d35, 1);
      g.fillRect(8, 8, w - 16, h - 8);
      g.fillStyle(0x363d47, 1);
      g.fillRect(14, 12, w - 28, h - 20);
      g.fillStyle(0x4b5159, 1);
      g.fillRect(8, h - 14, w - 16, 12);
    }

    g.fillStyle(PALETTE.woodSide, 1);
    g.beginPath();
    g.moveTo(8, 8);
    g.lineTo(22, 14);
    g.lineTo(22, h - 4);
    g.lineTo(8, h - 2);
    g.closePath();
    g.fillPath();

    g.fillStyle(PALETTE.playerAccent, 1);
    g.fillRect(18, Math.round(h * 0.54), 3, 4);
  } else {
    g.fillStyle(PALETTE.woodFront, 1);
    g.fillRect(8, 8, w - 16, h - 8);

    drawVerticalPanel(
      g,
      15,
      16,
      w - 30,
      34,
      PALETTE.woodTop,
      PALETTE.woodDark,
      0.75
    );
    drawVerticalPanel(
      g,
      15,
      58,
      w - 30,
      34,
      PALETTE.woodSide,
      PALETTE.woodDark,
      0.6
    );

    g.fillStyle(PALETTE.playerAccent, 1);
    g.fillRect(w - 19, Math.round(h * 0.54), 6, 4);
  }

  g.fillStyle(PALETTE.darkDetail, 0.7);
  g.fillRect(6, h - 3, w - 12, 3);
}

function drawWindow(
  g: ProceduralGraphics,
  w: number,
  h: number,
  curtainsOpen: boolean,
  windowMode: WindowVisualMode | undefined,
  moonNormX: number
): void {
  g.fillStyle(PALETTE.windowGlassBright, curtainsOpen ? 0.14 : 0.06);
  g.fillRect(4, h - 6, w - 8, 6);

  g.fillStyle(PALETTE.windowFrame, 1);
  g.fillRect(4, 2, w - 8, h - 8);

  const paneW = (w - 22) / 2;
  const paneH = h - 20;
  const panes = [9, 13 + paneW] as const;

  for (let idx = 0; idx < panes.length; idx += 1) {
    const px = panes[idx] ?? 9;
    const isLeftPane = idx === 0;

    if (windowMode === 'impossible-weather') {
      if (isLeftPane) {
        // Left pane: pouring storm rain under dark grey cloud
        g.fillStyle(0x2c3747, 1);
        g.fillRect(px, 7, paneW, paneH);
        g.fillStyle(0x525e70, 1);
        g.fillEllipse(px + paneW * 0.5, 14, paneW * 0.85, 12);
        g.fillStyle(0xa8c6e8, 0.85);
        for (let r = 0; r < 6; r += 1) {
          const rx = px + 6 + ((r * 9) % (paneW - 10));
          const ry = 22 + (r % 3) * 10;
          g.fillRect(rx, ry, 2, 8);
        }
      } else {
        // Right pane: crisp golden sunshine sky
        g.fillStyle(0x88ccf1, 1);
        g.fillRect(px, 7, paneW, paneH);
        g.fillStyle(0xf6cf65, 1);
        g.fillCircle(px + paneW * 0.72, 18, 7);
        g.fillStyle(0x6c8c69, 1);
        g.fillRect(px, 7 + paneH * 0.72, paneW, paneH * 0.28);
      }
    } else if (windowMode === 'inside-outside') {
      // A33: Window looks directly back inside this bedroom
      g.fillStyle(PALETTE.wallMain, 1);
      g.fillRect(px, 7, paneW, Math.round(paneH * 0.45));
      g.fillStyle(PALETTE.floorBase, 1);
      g.fillRect(
        px,
        7 + Math.round(paneH * 0.45),
        paneW,
        Math.round(paneH * 0.55)
      );
      g.fillStyle(PALETTE.rugOuter, 1);
      g.fillRect(
        px + paneW * 0.25,
        7 + paneH * 0.62,
        paneW * 0.5,
        paneH * 0.24
      );
      g.fillStyle(PALETTE.fabricFront, 1);
      g.fillRect(
        px + paneW * 0.68,
        7 + paneH * 0.42,
        paneW * 0.22,
        paneH * 0.34
      );
      g.fillStyle(PALETTE.woodFront, 1);
      g.fillRect(px + paneW * 0.1, 7 + paneH * 0.42, paneW * 0.18, paneH * 0.3);
    } else if (windowMode === 'following-moon') {
      // A34: Deep night sky with a full moon spanning laterally across both panes
      g.fillStyle(0x131d33, 1);
      g.fillRect(px, 7, paneW, paneH);
      g.fillStyle(0x283650, 1);
      g.fillRect(px, 7 + paneH * 0.72, paneW, paneH * 0.28);
      const totalSpanLeft = 9 + 10;
      const totalSpanRight = 13 + paneW + paneW - 10;
      const moonWorldX =
        totalSpanLeft + (totalSpanRight - totalSpanLeft) * moonNormX;
      if (moonWorldX >= px - 4 && moonWorldX <= px + paneW + 4) {
        const clampedMoonX = Math.max(
          px + 6,
          Math.min(px + paneW - 6, moonWorldX)
        );
        g.fillStyle(0xf5f2d8, 1);
        g.fillCircle(clampedMoonX, 20, 6);
      }
    } else {
      g.fillStyle(PALETTE.windowGlassBright, 1);
      g.fillRect(px, 7, paneW, paneH);

      if (windowMode === 'inverted') {
        // A07: Hills and rooftops hanging upside down from the top edge
        g.fillStyle(0x7d8f98, 1);
        g.beginPath();
        g.moveTo(px, 7);
        g.lineTo(px, 7 + paneH * 0.38);
        g.lineTo(px + paneW * 0.45, 7 + paneH * 0.54);
        g.lineTo(px + paneW, 7 + paneH * 0.34);
        g.lineTo(px + paneW, 7);
        g.closePath();
        g.fillPath();

        g.fillStyle(0x5e6d75, 1);
        g.fillRect(px + 4, 7, 14, paneH * 0.34);
        g.fillRect(px + paneW - 18, 7, 12, paneH * 0.42);
      } else {
        g.fillStyle(0x7d8f98, 1);
        g.beginPath();
        g.moveTo(px, 7 + paneH);
        g.lineTo(px, 7 + paneH * 0.64);
        g.lineTo(px + paneW * 0.45, 7 + paneH * 0.48);
        g.lineTo(px + paneW, 7 + paneH * 0.68);
        g.lineTo(px + paneW, 7 + paneH);
        g.closePath();
        g.fillPath();

        g.fillStyle(0x5e6d75, 1);
        g.fillRect(px + 4, 7 + paneH * 0.66, 14, paneH * 0.34);
        g.fillRect(px + paneW - 18, 7 + paneH * 0.58, 12, paneH * 0.42);
      }
    }

    g.fillStyle(0xffffff, 0.16);
    g.beginPath();
    g.moveTo(px, 7);
    g.lineTo(px + paneW * 0.65, 7);
    g.lineTo(px, 7 + paneH * 0.52);
    g.closePath();
    g.fillPath();
  }

  if (!curtainsOpen) {
    g.fillStyle(PALETTE.fabricFront, 0.92);
    g.fillRect(8, 6, w - 16, paneH + 2);
    g.fillStyle(PALETTE.fabricSide, 0.5);
    for (let y = 11; y < paneH + 4; y += 7) {
      g.fillRect(8, y, w - 16, 1);
    }
  } else {
    g.fillStyle(PALETTE.fabricFront, 0.85);
    g.fillRect(8, 6, 8, paneH + 2);
    g.fillRect(w - 16, 6, 8, paneH + 2);
  }

  g.fillStyle(PALETTE.wallMainTrim, 1);
  g.fillRect(0, h - 10, w, 5);
  g.fillStyle(PALETTE.wallCap, 1);
  g.fillRect(0, h - 5, w, 4);
}

function drawWallClockFace(g: ProceduralGraphics, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) / 2 - 2;

  g.fillStyle(PALETTE.contactShadow, 0.25);
  g.fillCircle(cx + 1, cy + 2, r);

  g.fillStyle(PALETTE.clockRim, 1);
  g.fillCircle(cx, cy, r);

  g.fillStyle(PALETTE.clockFace, 1);
  g.fillCircle(cx, cy, r - 4);

  g.fillStyle(PALETTE.darkDetail, 0.85);
  g.fillRect(cx - 1, cy - r + 6, 2, 3);
  g.fillRect(cx - 1, cy + r - 9, 2, 3);
  g.fillRect(cx - r + 6, cy - 1, 3, 2);
  g.fillRect(cx + r - 9, cy - 1, 3, 2);
}

function drawMirror(g: ProceduralGraphics, w: number, h: number): void {
  g.fillStyle(PALETTE.contactShadow, 0.22);
  g.fillRect(3, 4, w - 4, h - 4);

  g.fillStyle(PALETTE.woodFront, 1);
  g.fillRect(0, 0, w - 4, h - 4);

  const gx = 6;
  const gy = 6;
  const gw = w - 16;
  const gh = h - 16;
  g.fillStyle(PALETTE.mirrorGlass, 1);
  g.fillRect(gx, gy, gw, gh);

  g.fillStyle(PALETTE.mirrorHighlight, 0.45);
  g.beginPath();
  g.moveTo(gx, gy);
  g.lineTo(gx + gw * 0.72, gy);
  g.lineTo(gx, gy + gh * 0.55);
  g.closePath();
  g.fillPath();

  g.fillStyle(PALETTE.mirrorHighlight, 0.22);
  g.beginPath();
  g.moveTo(gx + gw, gy + gh * 0.35);
  g.lineTo(gx + gw, gy + gh * 0.58);
  g.lineTo(gx + gw * 0.35, gy + gh);
  g.lineTo(gx + gw * 0.12, gy + gh);
  g.closePath();
  g.fillPath();
}

function drawWardrobe(
  g: ProceduralGraphics,
  w: number,
  h: number,
  isOpen: boolean,
  nestedDepth: number,
  interiorMode?: WardrobeInteriorMode,
  contentVariant: 0 | 1 | 2 = 0
): void {
  const depth = 32;
  const bodyHeight = h - depth - 8;

  g.fillStyle(PALETTE.woodDark, 1);
  g.fillRect(4, h - 8, w - 14, 8);

  drawObliqueBox(g, {
    x: 0,
    bottomY: h - 6,
    width: w,
    depth,
    height: bodyHeight,
    colors: {
      top: PALETTE.woodTop,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
      highlight: PALETTE.floorPlankHighlight,
    },
  });

  const frontW = w - Math.min(Math.max(w * 0.12, 4), 14);
  const frontTop = h - 6 - bodyHeight;
  const doorW = Math.floor((frontW - 14) / 2);

  if (isOpen) {
    drawVerticalPanel(
      g,
      5,
      frontTop + 6,
      frontW - 10,
      bodyHeight - 12,
      PALETTE.darkDetailDeep
    );

    if (nestedDepth > 0) {
      // A05: Bounded nested miniature wardrobes inside the open cabinet
      const cavityW = frontW - 14;
      const cavityH = bodyHeight - 16;
      const layers = Math.min(nestedDepth, 3);
      for (let i = 0; i < layers; i += 1) {
        const inset = 4 + i * 7;
        const nw = Math.max(12, cavityW - inset * 2);
        const nh = Math.max(16, cavityH - inset * 2);
        const nx = 7 + inset;
        const ny = frontTop + 8 + inset;
        g.fillStyle(PALETTE.woodFront, 1);
        g.fillRect(nx, ny, nw, nh);
        g.fillStyle(PALETTE.woodTop, 1);
        g.fillRect(nx, ny, nw, 4);
        g.fillStyle(PALETTE.darkDetailDeep, 1);
        g.fillRect(nx + 3, ny + 5, Math.max(4, nw - 6), Math.max(6, nh - 8));
        g.fillStyle(PALETTE.woodSide, 1);
        g.fillRect(nx + 1, ny + 4, 2, nh - 6);
        g.fillRect(nx + nw - 3, ny + 4, 2, nh - 6);
      }
    } else if (interiorMode === 'flooded') {
      // A26: Rippling dark water filling the wardrobe bottom
      const cavityX = 6;
      const cavityW = frontW - 12;
      const waterH = Math.round((bodyHeight - 16) * 0.56);
      const waterY = frontTop + bodyHeight - 6 - waterH;
      g.fillStyle(0x28567a, 0.92);
      g.fillRect(cavityX, waterY, cavityW, waterH);
      g.fillStyle(0x6bb0de, 0.85);
      g.fillRect(cavityX, waterY, cavityW, 3);
      g.fillRect(cavityX + 6, waterY + 12, cavityW * 0.45, 2);
      g.fillRect(cavityX + cavityW * 0.4, waterY + 24, cavityW * 0.45, 2);
    } else if (interiorMode === 'changing') {
      // A27: Completely swapped stored items on successive opens
      if (contentVariant === 1) {
        g.fillStyle(PALETTE.woodFront, 1);
        g.fillRect(6, frontTop + 26, frontW - 12, 4);
        g.fillStyle(0xb85450, 1);
        g.fillRect(10, frontTop + 12, 22, 14);
        g.fillStyle(0xe8c468, 1);
        g.fillRect(38, frontTop + 14, 14, 12);
        g.fillStyle(PALETTE.playerCoat, 1);
        g.fillRect(24, frontTop + 36, 20, 42);
      } else if (contentVariant === 2) {
        g.fillStyle(PALETTE.woodFront, 1);
        g.fillRect(6, frontTop + 26, frontW - 12, 4);
        g.fillRect(6, frontTop + 56, frontW - 12, 4);
        g.fillStyle(0x7ca68c, 1);
        g.fillRect(12, frontTop + 34, 16, 22);
        g.fillStyle(PALETTE.clockFace, 1);
        g.fillRect(34, frontTop + 36, 16, 20);
      } else {
        g.fillStyle(PALETTE.woodFront, 1);
        g.fillRect(6, frontTop + 26, frontW - 12, 4);
        g.fillStyle(PALETTE.pillowShadow, 1);
        g.fillRect(10, frontTop + 14, 18, 12);
        g.fillStyle(PALETTE.playerAccent, 1);
        g.fillRect(36, frontTop + 18, 16, 8);
        g.fillStyle(PALETTE.wallMain, 1);
        g.fillRect(7, frontTop + 34, frontW - 14, 2);
        g.fillStyle(PALETTE.fabricFront, 1);
        g.beginPath();
        g.moveTo(18, frontTop + 36);
        g.lineTo(34, frontTop + 36);
        g.lineTo(38, frontTop + 74);
        g.lineTo(14, frontTop + 74);
        g.closePath();
        g.fillPath();
      }
    } else if (interiorMode === 'floating-clothes') {
      // A28: Hanging garments suspended mid-air with no rod or hanger
      g.fillStyle(PALETTE.fabricFront, 1);
      g.beginPath();
      g.moveTo(16, frontTop + 18);
      g.lineTo(32, frontTop + 18);
      g.lineTo(36, frontTop + 56);
      g.lineTo(12, frontTop + 56);
      g.closePath();
      g.fillPath();
      g.fillStyle(0x6b7f94, 1);
      g.beginPath();
      g.moveTo(38, frontTop + 22);
      g.lineTo(52, frontTop + 22);
      g.lineTo(55, frontTop + 58);
      g.lineTo(35, frontTop + 58);
      g.closePath();
      g.fillPath();
      g.fillStyle(PALETTE.contactShadow, 0.45);
      g.fillEllipse(24, frontTop + bodyHeight - 10, 18, 6);
      g.fillEllipse(45, frontTop + bodyHeight - 10, 16, 6);
    } else {
      g.fillStyle(PALETTE.woodFront, 1);
      g.fillRect(6, frontTop + 26, frontW - 12, 4);
      g.fillStyle(PALETTE.pillowShadow, 1);
      g.fillRect(10, frontTop + 14, 18, 12);
      g.fillStyle(PALETTE.playerAccent, 1);
      g.fillRect(36, frontTop + 18, 16, 8);
      g.fillStyle(PALETTE.wallMain, 1);
      g.fillRect(7, frontTop + 34, frontW - 14, 2);
      g.fillStyle(PALETTE.fabricFront, 1);
      g.beginPath();
      g.moveTo(18, frontTop + 36);
      g.lineTo(34, frontTop + 36);
      g.lineTo(38, frontTop + 74);
      g.lineTo(14, frontTop + 74);
      g.closePath();
      g.fillPath();
    }

    g.fillStyle(PALETTE.woodTop, 1);
    g.fillRect(1, frontTop + 4, 5, bodyHeight - 8);
    g.fillRect(frontW - 6, frontTop + 4, 5, bodyHeight - 8);
  } else {
    drawVerticalPanel(
      g,
      5,
      frontTop + 6,
      doorW,
      bodyHeight - 12,
      PALETTE.woodTop,
      PALETTE.woodDark,
      0.45
    );
    drawVerticalPanel(
      g,
      9 + doorW,
      frontTop + 6,
      doorW,
      bodyHeight - 12,
      PALETTE.woodTop,
      PALETTE.woodDark,
      0.45
    );
    g.fillStyle(PALETTE.darkDetail, 1);
    g.fillRect(doorW + 1, frontTop + Math.round(bodyHeight * 0.42), 3, 12);
    g.fillRect(doorW + 11, frontTop + Math.round(bodyHeight * 0.42), 3, 12);
  }
}

function drawBed(
  g: ProceduralGraphics,
  w: number,
  h: number,
  pillowLifted: boolean,
  pillowNoteVisible: boolean,
  overrides?: AnomalyVisualOverrides
): void {
  const bevel = 10;
  const frameW = w - bevel;

  drawFurnitureLegs(g, [
    { x: 4, topY: h - 12, width: 7, height: 12, color: PALETTE.woodDark },
    {
      x: frameW - 11,
      topY: h - 12,
      width: 7,
      height: 12,
      color: PALETTE.woodDark,
    },
  ]);

  drawObliqueBox(g, {
    x: 0,
    bottomY: h - 10,
    width: w,
    depth: 132,
    height: 18,
    colors: {
      top: PALETTE.woodTop,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
    },
    bevelRatio: 0.08,
  });

  drawObliqueBox(g, {
    x: 4,
    bottomY: h - 22,
    width: w - 8,
    depth: 124,
    height: 14,
    colors: {
      top: PALETTE.pillow,
      front: PALETTE.pillowShadow,
      side: PALETTE.wallMainTrim,
    },
    bevelRatio: 0.07,
  });

  drawObliqueBox(g, {
    x: 3,
    bottomY: h - 21,
    width: w - 6,
    depth: 82,
    height: 16,
    colors: {
      top: PALETTE.fabricTop,
      front: PALETTE.fabricFront,
      side: PALETTE.fabricSide,
      highlight: PALETTE.windowGlassBright,
    },
    bevelRatio: 0.07,
  });

  g.fillStyle(PALETTE.pillow, 0.9);
  g.fillRect(8, h - 119, frameW - 14, 9);

  if (overrides?.bedUnderneathBumpActive) {
    // A36: Shifting humanoid-like mound pressing upward beneath the blanket
    const phase = overrides.bedBumpPhase ?? 0;
    const shiftX = Math.sin(phase * 1.8) * 5;
    const shiftY = Math.cos(phase * 1.4) * 4;
    const cx = w * 0.46 + shiftX;
    const cy = h - 78 + shiftY;
    g.fillStyle(PALETTE.fabricSide, 0.9);
    g.fillEllipse(cx, cy, 44, 52);
    g.fillStyle(PALETTE.fabricTop, 0.95);
    g.fillEllipse(cx - 2, cy - 3, 34, 40);
    g.fillStyle(PALETTE.windowGlassBright, 0.45);
    g.fillEllipse(cx - 4, cy - 8, 18, 20);
  }

  drawObliqueBox(g, {
    x: 0,
    bottomY: 46,
    width: w,
    depth: 14,
    height: 30,
    colors: {
      top: PALETTE.woodTop,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
      highlight: PALETTE.floorPlankHighlight,
    },
    bevelRatio: 0.08,
  });

  if (pillowLifted) {
    g.fillStyle(PALETTE.pillowShadow, 0.45);
    g.fillRoundedRect(22, 39, w - 52, 22, 4);

    if (pillowNoteVisible) {
      // A08: Folded handwritten note revealed under the pillow
      g.fillStyle(PALETTE.clockFace, 1);
      g.fillRect(42, 42, 22, 14);
      g.lineStyle(1, PALETTE.darkDetail, 0.8);
      g.strokeRect(42, 42, 22, 14);
      g.fillStyle(PALETTE.darkDetailDeep, 0.7);
      g.fillRect(45, 46, 15, 2);
      g.fillRect(45, 50, 11, 2);
    }

    drawObliqueBox(g, {
      x: 10,
      bottomY: 90,
      width: w - 54,
      depth: 22,
      height: 10,
      colors: {
        top: PALETTE.pillow,
        front: PALETTE.pillowShadow,
        side: PALETTE.wallMainTrim,
      },
      bevelRatio: 0.1,
    });
  } else if (overrides?.bedPillowFloating) {
    // A37: Pillow hovers suspended in mid-air above the headboard casting a separated ground shadow
    g.fillStyle(PALETTE.contactShadow, 0.36);
    g.fillEllipse(20 + (w - 48) / 2, 62, w - 52, 16);
    drawObliqueBox(g, {
      x: 20,
      bottomY: 42,
      width: w - 48,
      depth: 24,
      height: 8,
      colors: {
        top: PALETTE.pillow,
        front: PALETTE.pillowShadow,
        side: PALETTE.wallMainTrim,
      },
      bevelRatio: 0.1,
    });
  } else {
    drawObliqueBox(g, {
      x: 20,
      bottomY: 64,
      width: w - 48,
      depth: 24,
      height: 8,
      colors: {
        top: PALETTE.pillow,
        front: PALETTE.pillowShadow,
        side: PALETTE.wallMainTrim,
      },
      bevelRatio: 0.1,
    });
  }
}

function drawBedsideTable(g: ProceduralGraphics, w: number, h: number): void {
  const legH = 14;
  const frontW = w - 6;

  drawFurnitureLegs(g, [
    { x: 4, topY: h - legH, width: 5, height: legH, color: PALETTE.woodDark },
    {
      x: frontW - 9,
      topY: h - legH,
      width: 5,
      height: legH,
      color: PALETTE.woodDark,
    },
  ]);

  drawObliqueBox(g, {
    x: 0,
    bottomY: h - legH + 2,
    width: w,
    depth: 22,
    height: 20,
    colors: {
      top: PALETTE.woodTop,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
      highlight: PALETTE.floorPlankHighlight,
    },
  });

  drawVerticalPanel(
    g,
    5,
    h - legH - 13,
    frontW - 10,
    10,
    PALETTE.woodTop,
    PALETTE.woodDark,
    0.55
  );
  g.fillStyle(PALETTE.darkDetail, 1);
  g.fillRect(Math.round(frontW / 2) - 3, h - legH - 9, 6, 2);
}

function drawLamp(
  g: ProceduralGraphics,
  w: number,
  h: number,
  isOn: boolean,
  unpoweredGlow = false
): void {
  const cx = w / 2;
  const lit = isOn || unpoweredGlow;

  if (lit) {
    g.fillStyle(PALETTE.lampGlow, 0.25);
    g.fillCircle(cx, 18, 15);
  }

  drawObliqueCylinder(
    g,
    cx,
    h - 4,
    8,
    4,
    6,
    PALETTE.darkDetailLight,
    PALETTE.darkDetail,
    PALETTE.darkDetailDeep
  );

  g.fillStyle(PALETTE.darkDetail, 1);
  g.fillRect(cx - 2, 22, 4, h - 30);

  g.fillStyle(lit ? PALETTE.lampGlow : PALETTE.lampShade, 1);
  g.beginPath();
  g.moveTo(cx - 7, 8);
  g.lineTo(cx + 7, 8);
  g.lineTo(cx + 12, 24);
  g.lineTo(cx - 12, 24);
  g.closePath();
  g.fillPath();

  g.fillStyle(PALETTE.lampShadeShadow, lit ? 0.35 : 0.65);
  g.beginPath();
  g.moveTo(cx + 2, 8);
  g.lineTo(cx + 7, 8);
  g.lineTo(cx + 12, 24);
  g.lineTo(cx + 3, 24);
  g.closePath();
  g.fillPath();

  g.fillStyle(PALETTE.lampShadeShadow, 1);
  g.fillEllipse(cx, 8, 14, 5);
}

function drawDesk(
  g: ProceduralGraphics,
  w: number,
  h: number,
  deskFocus: RuntimeObjectState['deskFocus'],
  arrangement: 0 | 1 | 2,
  overrides?: AnomalyVisualOverrides
): void {
  const legH = 26;
  const frontW = w - 12;

  drawFurnitureLegs(g, [
    {
      x: 10,
      topY: h - legH - 12,
      width: 6,
      height: legH,
      color: PALETTE.woodDark,
    },
    {
      x: frontW - 14,
      topY: h - legH - 12,
      width: 6,
      height: legH,
      color: PALETTE.woodDark,
    },
    { x: 4, topY: h - legH, width: 7, height: legH, color: PALETTE.woodSide },
    {
      x: frontW - 11,
      topY: h - legH,
      width: 7,
      height: legH,
      color: PALETTE.woodSide,
    },
  ]);

  drawObliqueBox(g, {
    x: frontW - 38,
    bottomY: h - 4,
    width: 38,
    depth: 24,
    height: legH - 4,
    colors: {
      top: PALETTE.woodFront,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
    },
  });

  drawObliqueBox(g, {
    x: 0,
    bottomY: h - legH + 2,
    width: w,
    depth: 30,
    height: 10,
    colors: {
      top: PALETTE.woodTop,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
      highlight: PALETTE.floorPlankHighlight,
    },
  });

  let nbX = 24;
  let nbY = deskFocus === 'notebook' ? h - legH - 20 : h - legH - 22;
  let mugX = deskFocus === 'mug' ? 86 : 82;
  let mugY = h - legH - 16;

  if (arrangement === 1) {
    nbX = 68;
    nbY = deskFocus === 'notebook' ? h - legH - 19 : h - legH - 21;
    mugX = deskFocus === 'mug' ? 28 : 32;
    mugY = h - legH - 15;
  } else if (arrangement === 2) {
    nbX = 44;
    nbY = deskFocus === 'notebook' ? h - legH - 15 : h - legH - 17;
    mugX = deskFocus === 'mug' ? 96 : 92;
    mugY = h - legH - 22;
  }

  g.fillStyle(PALETTE.fabricTop, 1);
  g.fillRect(nbX, nbY, 24, 16);
  g.fillStyle(PALETTE.pillow, 0.85);
  g.fillRect(nbX + 2, nbY + 2, 20, 2);
  if (
    overrides?.deskEndlessPageActive ||
    overrides?.deskRewritingText !== undefined
  ) {
    g.fillStyle(PALETTE.clockFace, 1);
    g.fillRect(nbX + 2, nbY + 4, 20, 10);
    g.fillStyle(
      overrides?.deskRewritingText !== undefined
        ? 0xb85450
        : PALETTE.darkDetail,
      0.85
    );
    g.fillRect(nbX + 4, nbY + 6, 14, 1.5);
    g.fillRect(nbX + 4, nbY + 9, 10, 1.5);
  }

  if (overrides?.deskMugTilted) {
    // A41: Mug lies tipped on its side yet liquid sits sideways perpendicular to gravity
    g.fillStyle(PALETTE.pillow, 1);
    g.fillRect(mugX - 6, mugY - 3, 11, 7);
    g.fillStyle(0x4b3123, 1);
    g.fillRect(mugX - 6, mugY - 2, 4, 5);
  } else {
    const mugCount = Math.max(1, Math.min(4, overrides?.deskMugCount ?? 1));
    const offsets: readonly (readonly [number, number])[] = [
      [0, 0],
      [11, -3],
      [-10, -4],
      [4, -8],
    ];
    for (let i = 0; i < mugCount; i += 1) {
      const pair = offsets[i];
      const ox = pair?.[0] ?? 0;
      const oy = pair?.[1] ?? 0;
      g.fillStyle(PALETTE.pillow, 1);
      g.fillCircle(mugX + ox, mugY + oy, 4.5);
      g.fillStyle(PALETTE.darkDetailDeep, 0.45);
      g.fillCircle(mugX + ox, mugY + oy, 2);
    }
  }
}

function drawChair(
  g: ProceduralGraphics,
  w: number,
  h: number,
  facingDir: 'n' | 's' | 'e' | 'w' = 'n'
): void {
  const legH = 16;
  const frontW = w - 6;

  drawFurnitureLegs(g, [
    {
      x: 5,
      topY: h - legH,
      width: 4,
      height: legH,
      color: PALETTE.darkDetailDeep,
    },
    {
      x: frontW - 9,
      topY: h - legH,
      width: 4,
      height: legH,
      color: PALETTE.darkDetailDeep,
    },
  ]);

  if (facingDir === 's') {
    // Backrest behind cushion facing camera (South)
    drawObliqueBox(g, {
      x: 4,
      bottomY: h - legH - 12,
      width: w - 8,
      depth: 7,
      height: 26,
      colors: {
        top: PALETTE.darkDetailLight,
        front: PALETTE.darkDetail,
        side: PALETTE.darkDetailDeep,
      },
    });
  }

  drawObliqueBox(g, {
    x: 2,
    bottomY: h - legH + 2,
    width: w - 4,
    depth: 20,
    height: 8,
    colors: {
      top: PALETTE.fabricTop,
      front: PALETTE.fabricFront,
      side: PALETTE.fabricSide,
    },
  });

  if (facingDir === 'n') {
    drawObliqueBox(g, {
      x: 4,
      bottomY: h - legH + 3,
      width: w - 8,
      depth: 7,
      height: 26,
      colors: {
        top: PALETTE.darkDetailLight,
        front: PALETTE.darkDetail,
        side: PALETTE.darkDetailDeep,
      },
    });
  } else if (facingDir === 'w') {
    drawObliqueBox(g, {
      x: w - 12,
      bottomY: h - legH + 2,
      width: 10,
      depth: 20,
      height: 26,
      colors: {
        top: PALETTE.darkDetailLight,
        front: PALETTE.darkDetail,
        side: PALETTE.darkDetailDeep,
      },
    });
  } else if (facingDir === 'e') {
    drawObliqueBox(g, {
      x: 2,
      bottomY: h - legH + 2,
      width: 10,
      depth: 20,
      height: 26,
      colors: {
        top: PALETTE.darkDetailLight,
        front: PALETTE.darkDetail,
        side: PALETTE.darkDetailDeep,
      },
    });
  }
}

function drawTelevision(
  g: ProceduralGraphics,
  w: number,
  h: number,
  isOn: boolean,
  channel: TelevisionChannel,
  overrides?: AnomalyVisualOverrides
): void {
  const standLegH = 10;
  const standFrontW = w - 12;

  drawFurnitureLegs(g, [
    {
      x: 6,
      topY: h - standLegH,
      width: 6,
      height: standLegH,
      color: PALETTE.darkDetailDeep,
    },
    {
      x: standFrontW - 12,
      topY: h - standLegH,
      width: 6,
      height: standLegH,
      color: PALETTE.darkDetailDeep,
    },
  ]);

  drawObliqueBox(g, {
    x: 0,
    bottomY: h - standLegH + 2,
    width: w,
    depth: 26,
    height: 22,
    colors: {
      top: PALETTE.woodTop,
      front: PALETTE.woodFront,
      side: PALETTE.woodSide,
      highlight: PALETTE.floorPlankHighlight,
    },
  });

  drawVerticalPanel(
    g,
    8,
    h - standLegH - 15,
    standFrontW - 16,
    11,
    PALETTE.darkDetailDeep
  );

  const cx = Math.round(standFrontW / 2);
  g.fillStyle(PALETTE.darkDetail, 1);
  g.fillRect(cx - 10, h - standLegH - 36, 20, 6);
  g.fillRect(cx - 4, h - standLegH - 42, 8, 8);

  drawObliqueBox(g, {
    x: 16,
    bottomY: h - standLegH - 40,
    width: w - 34,
    depth: 10,
    height: 36,
    colors: {
      top: PALETTE.darkDetailLight,
      front: PALETTE.darkDetail,
      side: PALETTE.darkDetailDeep,
    },
    bevelRatio: 0.08,
  });

  const screenX = 20;
  const screenY = h - standLegH - 72;
  const screenW = w - 50;
  const screenH = 28;

  const showPicture = isOn || Boolean(overrides?.tvStillBroadcastingActive);
  if (!showPicture) {
    g.fillStyle(PALETTE.tvScreen, 1);
    g.fillRect(screenX, screenY, screenW, screenH);
    g.fillStyle(PALETTE.tvScreenReflection, 0.65);
    g.beginPath();
    g.moveTo(screenX, screenY);
    g.lineTo(screenX + screenW * 0.48, screenY);
    g.lineTo(screenX, screenY + screenH * 0.72);
    g.closePath();
    g.fillPath();
  } else {
    drawTvChannelContent(
      g,
      screenX,
      screenY,
      screenW,
      screenH,
      channel,
      overrides
    );
  }

  g.fillStyle(isOn ? 0x6fcf97 : PALETTE.playerAccent, 0.95);
  g.fillRect(screenX + screenW - 5, screenY + screenH + 2, 3, 2);
}

/**
 * Reusable procedural television channel generator shared by both the in-world
 * TV screen and the enlarged inspection preview.
 */
export function drawTvChannelContent(
  g: ProceduralGraphics,
  x: number,
  y: number,
  w: number,
  h: number,
  channel: TelevisionChannel,
  overrides?: AnomalyVisualOverrides
): void {
  if (
    overrides?.tvFeedOverride === 'frozen-room' ||
    overrides?.tvFeedOverride === 'missing-furniture'
  ) {
    const isFrozen = overrides.tvFeedOverride === 'frozen-room';
    const missing = overrides.tvMissingFurnitureId;
    const snap = overrides.tvFrozenSnapshot;

    const wallH = Math.round(h * 0.42);
    g.fillStyle(PALETTE.wallMain, 1);
    g.fillRect(x, y, w, wallH);
    g.fillStyle(PALETTE.floorBase, 1);
    g.fillRect(x, y + wallH, w, h - wallH);
    // Window & Door on back wall
    g.fillStyle(PALETTE.windowGlassBright, 0.9);
    g.fillRect(x + w * 0.36, y + h * 0.08, w * 0.16, h * 0.22);
    g.fillStyle(PALETTE.woodFront, 1);
    g.fillRect(x + w * 0.08, y + h * 0.14, w * 0.11, h * 0.34);

    // Desk (+ chair) unless missing-furniture omitted 'desk'
    if (missing !== 'desk') {
      g.fillStyle(PALETTE.woodTop, 1);
      g.fillRect(x + w * 0.34, y + h * 0.42, w * 0.18, h * 0.14);
      g.fillStyle(PALETTE.fabricFront, 1);
      g.fillRect(x + w * 0.4, y + h * 0.56, w * 0.06, h * 0.1);
    }

    // Wardrobe (west) unless missing-furniture omitted 'wardrobe'
    if (missing !== 'wardrobe') {
      g.fillStyle(PALETTE.woodDark, 1);
      g.fillRect(x + w * 0.07, y + h * 0.52, w * 0.13, h * 0.26);
      if (snap?.wardrobeOpen) {
        g.fillStyle(PALETTE.woodDark, 0.7);
        g.fillRect(x + w * 0.05, y + h * 0.54, w * 0.03, h * 0.22);
      }
    }

    // Bed (east) unless missing-furniture omitted 'bed'
    if (missing !== 'bed') {
      g.fillStyle(PALETTE.fabricFront, 1);
      g.fillRect(x + w * 0.76, y + h * 0.48, w * 0.18, h * 0.32);
      g.fillStyle(PALETTE.pillow, 1);
      g.fillRect(x + w * 0.78, y + h * 0.49, w * 0.14, h * 0.09);
    }

    // Lamp glow if snap is on (or default on for room feed)
    if (snap === undefined || snap.lampOn) {
      g.fillStyle(PALETTE.lampGlow, 0.55);
      g.fillCircle(x + w * 0.68, y + h * 0.4, Math.max(3, h * 0.1));
    }

    if (isFrozen && snap !== undefined) {
      // Draw character marker frozen at earlier coordinates
      const normX = Math.max(0.16, Math.min(0.84, (snap.playerX - 100) / 760));
      const normY = Math.max(
        0.45,
        Math.min(0.88, 0.42 + ((snap.playerY - 180) / 460) * 0.48)
      );
      const px = x + w * normX;
      const py = y + h * normY;
      g.fillStyle(PALETTE.playerCoat, 1);
      g.fillRect(
        px - Math.max(2, w * 0.03),
        py - Math.max(4, h * 0.14),
        Math.max(4, w * 0.06),
        Math.max(4, h * 0.14)
      );
      g.fillStyle(PALETTE.playerAccent, 1);
      g.fillCircle(px, py - Math.max(5, h * 0.17), Math.max(1.8, w * 0.025));
    }
    return;
  }

  if (channel === 'weather') {
    g.fillStyle(0x7aa4b8, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(0xe9c46a, 1);
    g.fillCircle(x + w * 0.76, y + h * 0.28, Math.max(3, h * 0.14));
    g.fillStyle(0xdbe5e8, 0.9);
    g.fillRoundedRect(x + w * 0.16, y + h * 0.22, w * 0.28, h * 0.16, 3);
    g.fillStyle(0x52796f, 1);
    g.beginPath();
    g.moveTo(x, y + h);
    g.lineTo(x, y + h * 0.62);
    g.lineTo(x + w * 0.42, y + h * 0.44);
    g.lineTo(x + w, y + h * 0.66);
    g.lineTo(x + w, y + h);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x26323a, 0.85);
    g.fillRect(
      x,
      y + h - Math.max(4, Math.round(h * 0.16)),
      w,
      Math.max(4, Math.round(h * 0.16))
    );
  } else if (channel === 'abstract') {
    g.fillStyle(0x2c3e50, 1);
    g.fillRect(x, y, w, h);
    g.fillStyle(0xc79b58, 0.9);
    g.beginPath();
    g.moveTo(x + w * 0.5, y + h * 0.15);
    g.lineTo(x + w * 0.78, y + h * 0.5);
    g.lineTo(x + w * 0.5, y + h * 0.85);
    g.lineTo(x + w * 0.22, y + h * 0.5);
    g.closePath();
    g.fillPath();
    g.fillStyle(0x7d95a6, 0.9);
    g.fillCircle(x + w * 0.5, y + h * 0.5, Math.max(3, h * 0.16));
  } else if (channel === 'channel-zero') {
    // A03: Hidden Channel Zero showing high-contrast miniature bedroom + two distinct figures
    const wallH = Math.round(h * 0.44);
    const floorH = h - wallH;
    // Upper sage wall & lighter floor area for crisp silhouette contrast
    g.fillStyle(0x9ca79d, 1);
    g.fillRect(x, y, w, wallH);
    g.fillStyle(0xb99c7b, 1);
    g.fillRect(x, y + wallH, w, floorH);

    // Subtle sunlit window frame on back wall (right-center) & door frame (left)
    g.fillStyle(0xdfe8ec, 0.92);
    g.fillRect(x + w * 0.48, y + h * 0.08, w * 0.24, h * 0.24);
    g.fillStyle(0x6c584c, 1);
    g.fillRect(x + w * 0.07, y + h * 0.14, w * 0.14, h * 0.42);
    // Rug on floor beneath center-right area
    g.fillStyle(0xc6b59b, 1);
    g.fillRect(x + w * 0.36, y + h * 0.56, w * 0.44, h * 0.28);
    // Wardrobe & bed silhouettes at edges (kept clear of both figures)
    g.fillStyle(0x5c4738, 1);
    g.fillRect(x + w * 0.81, y + h * 0.3, w * 0.15, h * 0.46);

    // Figure 1 (right-center): resembles player character in blue-slate coat & warm head
    const f1X = x + w * 0.61;
    const f1HeadY = y + h * 0.41;
    const f1W = Math.max(4, w * 0.11);
    const legW = Math.max(1.5, f1W * 0.36);
    g.fillStyle(0x1f242c, 0.35);
    g.fillEllipse(f1X, y + h * 0.78, f1W * 1.4, Math.max(2, h * 0.08));
    g.fillStyle(PALETTE.playerCoat, 1);
    g.fillRect(f1X - f1W / 2, f1HeadY + h * 0.09, f1W, h * 0.19);
    g.fillStyle(0x2d343e, 1);
    g.fillRect(f1X - f1W * 0.42, f1HeadY + h * 0.27, legW, h * 0.11);
    g.fillRect(f1X + f1W * 0.06, f1HeadY + h * 0.27, legW, h * 0.11);
    g.fillStyle(PALETTE.playerAccent, 1);
    g.fillCircle(f1X, f1HeadY + h * 0.03, Math.max(2, w * 0.045));

    // Figure 2 (left-center, well separated): unexplained dark silhouette entity with pale head
    const f2X = x + w * 0.27;
    const f2HeadY = y + h * 0.37;
    const f2W = Math.max(4, w * 0.115);
    const f2LegW = Math.max(1.5, f2W * 0.36);
    g.fillStyle(0x12151b, 0.45);
    g.fillEllipse(f2X, y + h * 0.77, f2W * 1.45, Math.max(2, h * 0.08));
    // Pale subtle rim/halo behind dark torso for unambiguous separation
    g.fillStyle(0xe8e5dc, 0.42);
    g.fillRect(f2X - f2W * 0.62, f2HeadY + h * 0.08, f2W * 1.24, h * 0.22);
    g.fillStyle(0x11151d, 1);
    g.fillRect(f2X - f2W / 2, f2HeadY + h * 0.09, f2W, h * 0.21);
    g.fillRect(f2X - f2W * 0.42, f2HeadY + h * 0.29, f2LegW, h * 0.11);
    g.fillRect(f2X + f2W * 0.06, f2HeadY + h * 0.29, f2LegW, h * 0.11);
    g.fillStyle(0xe8e5dc, 1);
    g.fillCircle(f2X, f2HeadY + h * 0.03, Math.max(2, w * 0.045));
  } else {
    const colors = [
      0xd9d6cd, 0xe9c46a, 0x76c7c0, 0x6fcf97, 0xb5838d, 0xd66853, 0x457b9d,
    ];
    const barW = w / colors.length;
    const topH = Math.round(h * 0.78);
    colors.forEach((col, i) => {
      g.fillStyle(col, 1);
      g.fillRect(x + i * barW, y, Math.ceil(barW), topH);
    });
    g.fillStyle(0x20242b, 1);
    g.fillRect(x, y + topH, w * 0.5, h - topH);
    g.fillStyle(0xd9d6cd, 1);
    g.fillRect(x + w * 0.5, y + topH, w * 0.5, h - topH);
  }
}

export function createInitialObjectStateHelper(
  def: RoomObjectDefinition
): RuntimeObjectState {
  return createDefaultObjectState(
    {
      id: 'tmp',
      name: 'tmp',
      dimensions: {
        worldWidth: 960,
        worldHeight: 720,
        floorBounds: { x: 0, y: 0, width: 960, height: 720 },
        backWallHeight: 120,
        wallThickness: 20,
      },
      playerSpawn: { x: 0, y: 0 },
      objects: [def],
    },
    def.id
  );
}
