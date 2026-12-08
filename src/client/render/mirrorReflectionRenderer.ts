import * as Phaser from 'phaser';
import { computeRenderDepth } from '../core/depthSorting.ts';
import {
  toCardinalFacing,
  type CardinalFacing,
  type FacingDirection,
} from '../core/movement.ts';
import { PALETTE } from '../core/palette.ts';
import {
  BEDROOM_MIRROR_CONFIG,
  computeMirrorReflectionState,
  type MirrorReflectionConfig,
  type MirrorReflectionState,
  type ReflectionOverride,
} from '../core/reflection.ts';
import type { Point2D, RoomDefinition } from '../core/roomTypes.ts';
import {
  buildMirrorRoomSurfaces,
  type MirrorSurface,
} from '../core/mirrorRoom.ts';
import type { RuntimeObjectState } from '../core/objectState.ts';
import type { AnomalyVisualOverrides } from '../core/anomalyTypes.ts';
import { drawMirrorSurfaces, reflectedGroundY } from './mirrorRoomDrawing.ts';
import type { CharacterPose } from './characterRenderer.ts';

/**
 * Dedicated reflection renderer for the bedroom mirror.
 * Displays a clipped, non-colliding reflection of the character using cached
 * body-part textures, decoupled so Phase 3 anomalies can override its state.
 */
export class MirrorReflectionRenderer {
  readonly worldObject: Phaser.GameObjects.Container;

  private readonly config: MirrorReflectionConfig;
  private readonly figure: Phaser.GameObjects.Container;
  private readonly roomBehind: Phaser.GameObjects.Graphics;
  private readonly roomInFront: Phaser.GameObjects.Graphics;
  private roomSurfaces: readonly MirrorSurface[] = [];
  private roomSignature = '';
  private drawnRoomSignature: string | null = null;
  private drawnBehindCount = -1;
  private readonly maskGraphics: Phaser.GameObjects.Graphics;
  private readonly leftLeg: Phaser.GameObjects.Image;
  private readonly rightLeg: Phaser.GameObjects.Image;
  private readonly leftArm: Phaser.GameObjects.Image;
  private readonly rightArm: Phaser.GameObjects.Image;
  private readonly torso: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  private readonly extraFigureGraphics: Phaser.GameObjects.Graphics;
  private readonly appearanceGraphics: Phaser.GameObjects.Graphics;

  private currentCardinal: CardinalFacing = 's';
  private walkPhase = 0;
  private latestState: MirrorReflectionState;

  constructor(
    scene: Phaser.Scene,
    config: MirrorReflectionConfig = BEDROOM_MIRROR_CONFIG,
    private readonly roomView?: {
      readonly room: RoomDefinition;
      readonly getState: (id: string) => RuntimeObjectState;
    }
  ) {
    this.config = config;

    // Clipped strictly to the inner mirror glass rectangle via Phaser 4 Mask filter
    this.maskGraphics = scene.add.graphics({ x: 0, y: 0 });
    this.maskGraphics.fillStyle(0xffffff, 1);
    this.maskGraphics.fillRect(
      config.glassRect.x,
      config.glassRect.y,
      config.glassRect.width,
      config.glassRect.height
    );
    this.maskGraphics.setVisible(false);

    const depth = computeRenderDepth('wall', config.mirrorBaselineY, 2.5);
    this.worldObject = scene.add.container(0, 0).setDepth(depth);
    this.worldObject.enableFilters();
    this.worldObject.filters?.external.addMask(
      this.maskGraphics,
      false,
      scene.cameras.main
    );
    this.roomBehind = scene.add.graphics();
    this.roomInFront = scene.add.graphics();
    this.figure = scene.add.container(0, 0);
    this.worldObject.add([this.roomBehind, this.figure, this.roomInFront]);

    this.leftLeg = scene.add.image(-5, -18, 'char:leg').setOrigin(0.5, 0);
    this.rightLeg = scene.add.image(5, -18, 'char:leg').setOrigin(0.5, 0);
    this.leftArm = scene.add.image(-11, -37, 'char:arm').setOrigin(0.5, 0);
    this.rightArm = scene.add.image(11, -37, 'char:arm').setOrigin(0.5, 0);
    this.torso = scene.add.image(0, -16, 'char:torso:s').setOrigin(0.5, 1);
    this.head = scene.add.image(0, -40, 'char:head:s').setOrigin(0.5, 1);

    for (const part of [
      this.leftLeg,
      this.rightLeg,
      this.leftArm,
      this.torso,
      this.rightArm,
      this.head,
    ]) {
      part.setTint(PALETTE.mirrorHighlight);
    }

    this.extraFigureGraphics = scene.add.graphics();
    this.appearanceGraphics = scene.add.graphics();

    this.figure.add([
      this.extraFigureGraphics,
      this.leftLeg,
      this.rightLeg,
      this.leftArm,
      this.torso,
      this.rightArm,
      this.head,
      this.appearanceGraphics,
    ]);
    this.figure.setVisible(false);

    this.latestState = {
      visible: false,
      worldX: config.mirrorCenterX,
      worldY: config.mirrorBaselineY - 24,
      facing: 's',
      isMoving: false,
      scale: 0.8,
      alpha: 0,
    };
  }

  update(
    playerGround: Point2D,
    playerFacing: FacingDirection,
    isMoving: boolean,
    deltaSeconds: number,
    override?: ReflectionOverride,
    roomOverrides?: AnomalyVisualOverrides,
    sourcePose?: CharacterPose
  ): MirrorReflectionState {
    if (this.roomView) {
      const signature = JSON.stringify([
        this.roomView.getState('bed').pillowLifted,
        this.roomView.getState('lamp').isOn,
        this.roomView.getState('wardrobe').isOpen,
        this.roomView.getState('desk').deskFocus,
        roomOverrides?.deskArrangement,
        roomOverrides?.chairPosition,
        roomOverrides?.chairFacingDir,
        roomOverrides?.chairElevationOffset,
        roomOverrides?.chairEmptyHidden,
        roomOverrides?.bedPillowFloating,
        roomOverrides?.bedImpossibleExtended,
        roomOverrides?.lampUnpoweredGlow,
        roomOverrides?.deskMugCount,
      ]);
      if (signature !== this.roomSignature) {
        this.roomSignature = signature;
        this.roomSurfaces = buildMirrorRoomSurfaces(
          this.roomView.room,
          this.config,
          this.roomView.getState,
          roomOverrides
        );
      }
    }
    const state = computeMirrorReflectionState(
      playerGround,
      playerFacing,
      isMoving,
      this.config,
      override
    );
    this.latestState = state;

    const groundY = reflectedGroundY(state, this.config);
    const behindCount = this.roomSurfaces.reduce(
      (count, surface) => count + Number(surface.distance >= groundY),
      0
    );
    // Player movement changes partition membership only when crossing a surface.
    // Keep static graphics intact between crossings; figure animation remains live.
    if (
      this.drawnRoomSignature !== this.roomSignature ||
      this.drawnBehindCount !== behindCount
    ) {
      this.roomBehind.clear();
      this.roomInFront.clear();
      drawMirrorSurfaces(
        this.roomBehind,
        this.roomSurfaces.filter((surface) => surface.distance >= groundY)
      );
      drawMirrorSurfaces(
        this.roomInFront,
        this.roomSurfaces.filter((surface) => surface.distance < groundY)
      );
      this.drawnRoomSignature = this.roomSignature;
      this.drawnBehindCount = behindCount;
    }
    this.figure.setVisible(state.visible);
    if (!state.visible) {
      return state;
    }

    const cardinal = toCardinalFacing(state.facing);
    if (cardinal !== this.currentCardinal) {
      this.currentCardinal = cardinal;
      this.applyFacing(cardinal);
    }

    this.figure.setPosition(state.worldX, state.worldY);
    this.figure.setScale(state.scale);
    this.figure.setAlpha(state.alpha);
    this.leftLeg.setRotation(0).setY(-18);
    this.rightLeg.setRotation(0).setY(-18);
    this.torso.setY(-16);
    this.head.setY(-40);
    this.leftArm.setY(-37);
    this.rightArm.setY(-37);
    this.leftArm.setScale(1);
    this.rightArm.setScale(1);
    this.leftLeg.setScale(1);
    this.rightLeg.setScale(1);

    const coatTint =
      state.appearanceVariant === 'crimson-coat'
        ? 0xb54848
        : state.appearanceVariant === 'tall-crest'
          ? 0x436a6e
          : PALETTE.mirrorHighlight;
    this.torso.setTint(coatTint);
    this.leftArm.setTint(coatTint);
    this.rightArm.setTint(coatTint);

    this.appearanceGraphics.clear();
    if (state.appearanceVariant === 'hat') {
      this.appearanceGraphics.fillStyle(0x1f242c, 0.96);
      this.appearanceGraphics.fillRect(-13, -55, 26, 4);
      this.appearanceGraphics.fillRoundedRect(-8, -66, 16, 12, 3);
    } else if (state.appearanceVariant === 'crimson-coat') {
      this.appearanceGraphics.fillStyle(0xc85a5a, 0.94);
      this.appearanceGraphics.fillRoundedRect(-12, -41, 24, 24, 3);
      this.appearanceGraphics.fillStyle(0xe8d5b7, 0.9);
      this.appearanceGraphics.fillRect(-7, -42, 14, 5);
    } else if (state.appearanceVariant === 'tall-crest') {
      this.appearanceGraphics.fillStyle(0x28363c, 0.96);
      this.appearanceGraphics.beginPath();
      this.appearanceGraphics.moveTo(-10, -52);
      this.appearanceGraphics.lineTo(0, -70);
      this.appearanceGraphics.lineTo(10, -52);
      this.appearanceGraphics.closePath();
      this.appearanceGraphics.fillPath();
      this.appearanceGraphics.fillRoundedRect(-11, -40, 22, 23, 2);
    }

    this.extraFigureGraphics.clear();
    if (state.extraFigureVisible) {
      const dx =
        ((state.extraFigureX ?? state.worldX - 9) - state.worldX) /
        Math.max(0.2, state.scale);
      this.extraFigureGraphics.fillStyle(0x10141c, 0.9);
      this.extraFigureGraphics.fillRoundedRect(dx - 8, -42, 16, 26, 3);
      this.extraFigureGraphics.fillCircle(dx, -49, 6);
      this.extraFigureGraphics.fillStyle(0xd8d4cb, 0.72);
      this.extraFigureGraphics.fillCircle(dx - 2, -50, 1.3);
      this.extraFigureGraphics.fillCircle(dx + 2, -50, 1.3);
    }

    if (state.armWaveAngle !== undefined) {
      this.rightArm.setRotation(state.armWaveAngle);
      this.leftArm.setRotation(
        state.isMoving ? -Math.sin(this.walkPhase) * 0.2 : 0
      );
    } else if (state.isMoving) {
      this.walkPhase += Math.min(deltaSeconds, 0.1) * 10.5;
      const swing = Math.sin(this.walkPhase);
      this.leftArm.setRotation(-swing * 0.2);
      this.rightArm.setRotation(swing * 0.2);
      this.leftLeg.setY(-18 + Math.max(0, swing) * -2.2);
      this.rightLeg.setY(-18 + Math.max(0, -swing) * -2.2);
    } else {
      this.leftArm.setRotation(0);
      this.rightArm.setRotation(0);
      this.leftLeg.setY(-18);
      this.rightLeg.setY(-18);
    }

    if (state.isMoving && state.armWaveAngle !== undefined) {
      this.walkPhase += Math.min(deltaSeconds, 0.1) * 10.5;
      const swing = Math.sin(this.walkPhase);
      this.leftLeg.setY(-18 + Math.max(0, swing) * -2.2);
      this.rightLeg.setY(-18 + Math.max(0, -swing) * -2.2);
    }

    // Normal reflection shares the exact live pose, including idle breathing.
    // Independent and delayed anomalies keep their authored animation clocks.
    if (
      sourcePose &&
      override?.isMoving === undefined &&
      override?.armWaveAngle === undefined
    ) {
      for (const [part, source] of [
        [this.leftLeg, sourcePose.leftLeg],
        [this.rightLeg, sourcePose.rightLeg],
        [this.leftArm, sourcePose.leftArm],
        [this.rightArm, sourcePose.rightArm],
        [this.torso, sourcePose.torso],
        [this.head, sourcePose.head],
      ] satisfies readonly (readonly [
        Phaser.GameObjects.Image,
        {
          readonly y: number;
          readonly rotation: number;
          readonly scaleY: number;
        },
      ])[]) {
        part.setY(source.y);
        part.setRotation(source.rotation);
        part.setScale(1, source.scaleY);
      }
    }

    return state;
  }

  getLatestState(): MirrorReflectionState {
    return this.latestState;
  }

  getPose(): CharacterPose {
    return {
      leftLeg: this.leftLeg,
      rightLeg: this.rightLeg,
      leftArm: this.leftArm,
      rightArm: this.rightArm,
      torso: this.torso,
      head: this.head,
    };
  }

  getRoomSurfaces(): readonly MirrorSurface[] {
    return this.roomSurfaces;
  }

  destroy(): void {
    this.worldObject.filters?.external.clear();
    this.maskGraphics.destroy();
    this.worldObject.destroy();
  }

  private applyFacing(facing: CardinalFacing): void {
    this.torso.setTexture(`char:torso:${facing}`);
    this.head.setTexture(`char:head:${facing}`);

    if (facing === 'n' || facing === 's') {
      this.leftArm.setPosition(-11, -37);
      this.rightArm.setPosition(11, -37);
      this.leftLeg.setPosition(-5, -18);
      this.rightLeg.setPosition(5, -18);
    } else if (facing === 'e') {
      this.leftArm.setPosition(-2, -37);
      this.rightArm.setPosition(3, -37);
      this.leftLeg.setPosition(-2, -18);
      this.rightLeg.setPosition(2, -18);
    } else {
      this.leftArm.setPosition(-3, -37);
      this.rightArm.setPosition(2, -37);
      this.leftLeg.setPosition(-2, -18);
      this.rightLeg.setPosition(2, -18);
    }
  }
}
