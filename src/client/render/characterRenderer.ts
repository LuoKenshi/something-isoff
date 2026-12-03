import * as Phaser from 'phaser';
import type { CharacterPose } from '../core/characterPose.ts';
export type { CharacterPose } from '../core/characterPose.ts';
import { computeRenderDepth } from '../core/depthSorting.ts';
import {
  toCardinalFacing,
  type CardinalFacing,
  type FacingDirection,
} from '../core/movement.ts';
import { PALETTE } from '../core/palette.ts';
import {
  drawContactShadow,
  ensureCachedTexture,
} from './proceduralPrimitives.ts';

/**
 * Visual dimensions refined by ~18% for clearer readability at full-room overview
 * while keeping the ground-plane physical footprint compact and unchanged.
 */
export const PLAYER_VISUAL_SIZE = {
  width: 34,
  height: 64,
} as const;

export const PLAYER_FOOTPRINT = {
  width: 26,
  height: 14,
} as const;

export type CharacterVisualController = {
  readonly container: Phaser.GameObjects.Container;
  readonly shadow: Phaser.GameObjects.Image;
  readonly pose: CharacterPose;
  update: (
    groundX: number,
    groundY: number,
    facing: FacingDirection,
    isMoving: boolean,
    deltaSeconds: number
  ) => void;
  destroy: () => void;
};

/**
 * Stylised low-poly-inspired humanoid character rendered from cached geometric
 * body-part textures with lightweight idle/walk animation and decoupled ground shadow.
 */
export function createCharacterVisual(
  scene: Phaser.Scene,
  spawnX: number,
  spawnY: number
): CharacterVisualController {
  ensureCharacterTextures(scene);

  const shadow = scene.add
    .image(spawnX, spawnY, 'char:shadow')
    .setOrigin(0.5, 0.5)
    .setDepth(computeRenderDepth('shadow', spawnY, 1));

  const container = scene.add
    .container(spawnX, spawnY)
    .setDepth(computeRenderDepth('entity', spawnY, 0));

  const leftLeg = scene.add.image(-5, -18, 'char:leg').setOrigin(0.5, 0);
  const rightLeg = scene.add.image(5, -18, 'char:leg').setOrigin(0.5, 0);
  const leftArm = scene.add.image(-11, -37, 'char:arm').setOrigin(0.5, 0);
  const rightArm = scene.add.image(11, -37, 'char:arm').setOrigin(0.5, 0);
  const torso = scene.add.image(0, -16, 'char:torso:s').setOrigin(0.5, 1);
  const head = scene.add.image(0, -40, 'char:head:s').setOrigin(0.5, 1);

  container.add([leftLeg, rightLeg, leftArm, torso, rightArm, head]);

  let currentCardinal: CardinalFacing = 's';
  let walkPhase = 0;
  let idlePhase = 0;

  const applyFacingLayout = (facing: CardinalFacing): void => {
    torso.setTexture(`char:torso:${facing}`);
    head.setTexture(`char:head:${facing}`);

    if (facing === 'n') {
      leftArm.setPosition(-11, -37);
      rightArm.setPosition(11, -37);
      leftLeg.setPosition(-5, -18);
      rightLeg.setPosition(5, -18);
      container.sendToBack(head);
      container.bringToTop(torso);
      container.bringToTop(head);
      container.bringToTop(leftArm);
      container.bringToTop(rightArm);
    } else if (facing === 's') {
      leftArm.setPosition(-11, -37);
      rightArm.setPosition(11, -37);
      leftLeg.setPosition(-5, -18);
      rightLeg.setPosition(5, -18);
      container.bringToTop(torso);
      container.bringToTop(leftArm);
      container.bringToTop(rightArm);
      container.bringToTop(head);
    } else if (facing === 'e') {
      leftArm.setPosition(-2, -37);
      rightArm.setPosition(3, -37);
      leftLeg.setPosition(-2, -18);
      rightLeg.setPosition(2, -18);
      container.sendToBack(leftArm);
      container.sendToBack(leftLeg);
      container.bringToTop(rightLeg);
      container.bringToTop(torso);
      container.bringToTop(head);
      container.bringToTop(rightArm);
    } else {
      leftArm.setPosition(-3, -37);
      rightArm.setPosition(2, -37);
      leftLeg.setPosition(-2, -18);
      rightLeg.setPosition(2, -18);
      container.sendToBack(rightArm);
      container.sendToBack(rightLeg);
      container.bringToTop(leftLeg);
      container.bringToTop(torso);
      container.bringToTop(head);
      container.bringToTop(leftArm);
    }
  };

  applyFacingLayout(currentCardinal);

  const update = (
    groundX: number,
    groundY: number,
    facing: FacingDirection,
    isMoving: boolean,
    deltaSeconds: number
  ): void => {
    const dt = Math.max(0, Math.min(deltaSeconds, 0.1));
    const cardinal = toCardinalFacing(facing);
    if (cardinal !== currentCardinal) {
      currentCardinal = cardinal;
      applyFacingLayout(cardinal);
    }

    container.setPosition(groundX, groundY);
    container.setDepth(computeRenderDepth('entity', groundY, 0));

    shadow.setPosition(groundX, groundY - 1);
    shadow.setDepth(computeRenderDepth('shadow', groundY, 1));

    if (isMoving) {
      walkPhase += dt * 10.5;
      const swing = Math.sin(walkPhase);
      const subtleStride = Math.abs(Math.cos(walkPhase)) * 1.25;

      if (cardinal === 'e' || cardinal === 'w') {
        leftArm.setScale(1);
        rightArm.setScale(1);
        leftLeg.setScale(1);
        rightLeg.setScale(1);
        leftLeg.setRotation(swing * 0.36);
        rightLeg.setRotation(-swing * 0.36);
        leftArm.setRotation(-swing * 0.32);
        rightArm.setRotation(swing * 0.32);
        leftLeg.setY(-18);
        rightLeg.setY(-18);
      } else {
        leftLeg.setRotation(0);
        rightLeg.setRotation(0);
        leftLeg.setY(-18 + Math.max(0, swing) * -3);
        rightLeg.setY(-18 + Math.max(0, -swing) * -3);
        // Forward/backward swing projects mostly into depth, not sideways.
        const depthSwing = swing * (cardinal === 'n' ? -1 : 1);
        leftArm
          .setRotation(-depthSwing * 0.035)
          .setScale(1, 1 + depthSwing * 0.1);
        rightArm
          .setRotation(-depthSwing * 0.035)
          .setScale(1, 1 - depthSwing * 0.1);
        leftLeg.setScale(1, 1 - Math.max(0, swing) * 0.12);
        rightLeg.setScale(1, 1 - Math.max(0, -swing) * 0.12);
      }

      torso.setY(-16 - subtleStride * 0.65);
      head.setY(-40 - subtleStride * 0.85);
      leftArm.setY(-37 - subtleStride * 0.55);
      rightArm.setY(-37 - subtleStride * 0.55);
      if (cardinal === 'n' || cardinal === 's') {
        const depthSwing = swing * (cardinal === 'n' ? -1 : 1);
        leftArm.y += depthSwing * 1.8;
        rightArm.y -= depthSwing * 1.8;
      }
    } else {
      leftArm.setScale(1);
      rightArm.setScale(1);
      leftLeg.setScale(1);
      rightLeg.setScale(1);
      idlePhase += dt * 2.2;
      const breathe = Math.sin(idlePhase) * 0.75;

      leftLeg.setRotation(0);
      rightLeg.setRotation(0);
      leftLeg.setY(-18);
      rightLeg.setY(-18);
      leftArm.setRotation(0);
      rightArm.setRotation(0);
      leftArm.setY(-37 + breathe * 0.45);
      rightArm.setY(-37 + breathe * 0.45);
      torso.setY(-16 + breathe * 0.55);
      head.setY(-40 + breathe * 0.85);
    }
  };

  return {
    container,
    shadow,
    pose: { leftLeg, rightLeg, leftArm, rightArm, torso, head },
    update,
    destroy: () => {
      container.destroy();
      shadow.destroy();
    },
  };
}

function ensureCharacterTextures(scene: Phaser.Scene): void {
  ensureCachedTexture(scene, 'char:shadow', 36, 18, (g) => {
    drawContactShadow(g, 18, 9, 30, 12, 0.32);
  });

  ensureCachedTexture(scene, 'char:leg', 8, 19, (g) => {
    g.fillStyle(PALETTE.playerPants, 1);
    g.fillRect(1, 0, 6, 13);
    g.fillStyle(PALETTE.playerShoes, 1);
    g.fillRect(0, 13, 8, 6);
  });

  ensureCachedTexture(scene, 'char:arm', 7, 20, (g) => {
    g.fillStyle(PALETTE.playerCoatShadow, 1);
    g.fillRect(1, 0, 5, 15);
    g.fillStyle(PALETTE.playerSkin, 1);
    g.fillRect(1, 15, 5, 5);
  });

  const facings: readonly CardinalFacing[] = ['s', 'n', 'e', 'w'];
  for (const facing of facings) {
    ensureCachedTexture(scene, `char:torso:${facing}`, 24, 26, (g) => {
      drawTorso(g, facing);
    });
    ensureCachedTexture(scene, `char:head:${facing}`, 22, 22, (g) => {
      drawHead(g, facing);
    });
  }
}

function drawTorso(
  g: Phaser.GameObjects.Graphics,
  facing: CardinalFacing
): void {
  if (facing === 's' || facing === 'n') {
    g.fillStyle(PALETTE.playerCoat, 1);
    g.beginPath();
    g.moveTo(3, 2);
    g.lineTo(21, 2);
    g.lineTo(23, 25);
    g.lineTo(1, 25);
    g.closePath();
    g.fillPath();

    g.fillStyle(PALETTE.playerCoatShadow, 0.55);
    g.beginPath();
    g.moveTo(14, 2);
    g.lineTo(21, 2);
    g.lineTo(23, 25);
    g.lineTo(14, 25);
    g.closePath();
    g.fillPath();

    g.fillStyle(PALETTE.playerAccent, 1);
    g.fillRect(5, 0, 14, 6);
    if (facing === 's') {
      g.fillStyle(PALETTE.playerAccentShadow, 1);
      g.fillRect(10, 5, 5, 7);
      g.fillStyle(PALETTE.darkDetailDeep, 0.35);
      g.fillRect(11, 12, 1, 12);
    } else {
      g.fillStyle(PALETTE.playerAccentShadow, 0.8);
      g.fillRect(7, 5, 10, 4);
    }
  } else {
    g.fillStyle(PALETTE.playerCoat, 1);
    g.beginPath();
    g.moveTo(6, 2);
    g.lineTo(18, 2);
    g.lineTo(19, 25);
    g.lineTo(5, 25);
    g.closePath();
    g.fillPath();

    g.fillStyle(PALETTE.playerAccent, 1);
    g.fillRect(6, 0, 12, 6);
    if (facing === 'e') {
      g.fillStyle(PALETTE.playerAccentShadow, 1);
      g.fillRect(13, 5, 4, 6);
    } else {
      g.fillStyle(PALETTE.playerAccentShadow, 1);
      g.fillRect(7, 5, 4, 6);
    }
  }
}

function drawHead(
  g: Phaser.GameObjects.Graphics,
  facing: CardinalFacing
): void {
  g.fillStyle(PALETTE.playerSkin, 1);
  g.fillRoundedRect(4, 4, 14, 16, 5);

  if (facing === 'n') {
    g.fillStyle(PALETTE.playerHair, 1);
    g.fillRoundedRect(3, 1, 16, 17, 5);
  } else if (facing === 's') {
    g.fillStyle(PALETTE.playerHair, 1);
    g.fillRoundedRect(3, 1, 16, 8, 4);
    g.fillRect(3, 6, 2, 6);
    g.fillRect(17, 6, 2, 6);
    g.fillStyle(PALETTE.darkDetailDeep, 0.85);
    g.fillRect(7, 12, 2, 3);
    g.fillRect(13, 12, 2, 3);
  } else if (facing === 'e') {
    g.fillStyle(PALETTE.playerHair, 1);
    g.fillRoundedRect(3, 1, 15, 8, 4);
    g.fillRect(3, 5, 6, 11);
    g.fillStyle(PALETTE.darkDetailDeep, 0.85);
    g.fillRect(14, 12, 3, 3);
  } else {
    g.fillStyle(PALETTE.playerHair, 1);
    g.fillRoundedRect(4, 1, 15, 8, 4);
    g.fillRect(13, 5, 6, 11);
    g.fillStyle(PALETTE.darkDetailDeep, 0.85);
    g.fillRect(5, 12, 3, 3);
  }
}
