import type * as Phaser from 'phaser';
import { computeRenderDepth } from '../core/depthSorting.ts';
import type { SessionObjectStateStore } from '../core/objectState.ts';
import { PALETTE } from '../core/palette.ts';
import type { RoomDefinition } from '../core/roomTypes.ts';
import { ensureCachedTexture } from './proceduralPrimitives.ts';
import {
  createInitialObjectStateHelper,
  createRenderedRoomObject,
  type RenderedRoomObject,
} from './roomObjectFactory.ts';

export type BuiltRoomScene = {
  readonly shellImage: Phaser.GameObjects.Image;
  readonly objects: readonly RenderedRoomObject[];
  readonly objectsById: ReadonlyMap<string, RenderedRoomObject>;
};

/**
 * Renders a complete data-driven room:
 * - Static architectural shell (floor, planks, back wall, side walls, diorama edge) baked once
 * - Independent room objects instantiated on their respective depth layers
 */
export function renderRoomEnvironment(
  scene: Phaser.Scene,
  room: RoomDefinition,
  stateStore?: SessionObjectStateStore
): BuiltRoomScene {
  const shellKey = buildRoomShellTexture(scene, room);
  const shellImage = scene.add
    .image(0, 0, shellKey)
    .setOrigin(0, 0)
    .setDepth(computeRenderDepth('floor', 0, 0));

  const objects: RenderedRoomObject[] = [];
  const objectsById = new Map<string, RenderedRoomObject>();

  for (const def of room.objects) {
    const initialState =
      stateStore !== undefined
        ? stateStore.getState(def.id)
        : createInitialObjectStateHelper(def);
    const rendered = createRenderedRoomObject(
      scene,
      room.id,
      def,
      initialState
    );
    objects.push(rendered);
    objectsById.set(def.id, rendered);
  }

  return {
    shellImage,
    objects,
    objectsById,
  };
}

function buildRoomShellTexture(
  scene: Phaser.Scene,
  room: RoomDefinition
): string {
  const {
    worldWidth,
    worldHeight,
    floorBounds,
    backWallHeight,
    wallThickness,
  } = room.dimensions;
  const key = `room-shell:${room.id}`;

  return ensureCachedTexture(scene, key, worldWidth, worldHeight, (g) => {
    const fx = floorBounds.x;
    const fy = floorBounds.y;
    const fw = floorBounds.width;
    const fh = floorBounds.height;
    const wallTopY = fy - backWallHeight;
    const slabThickness = 20;

    // 1. Subtle diorama drop shadow under the entire room slab
    g.fillStyle(PALETTE.contactShadow, 0.35);
    g.fillRoundedRect(
      fx - wallThickness + 8,
      fy - 8,
      fw + wallThickness * 2,
      fh + slabThickness + 16,
      10
    );

    // 2. Floor surface + subtle low-poly plank bands
    g.fillStyle(PALETTE.floorBase, 1);
    g.fillRect(fx, fy, fw, fh);

    const plankHeight = 38;
    let plankIndex = 0;
    for (let py = fy; py < fy + fh; py += plankHeight) {
      const h = Math.min(plankHeight, fy + fh - py);
      const tone =
        plankIndex % 3 === 0 ? PALETTE.floorPlank : PALETTE.floorPlankHighlight;
      g.fillStyle(tone, 0.24);
      g.fillRect(fx, py, fw, h - 1);

      // Horizontal seam
      g.fillStyle(PALETTE.floorEdgeSide, 0.12);
      g.fillRect(fx, py + h - 1, fw, 1);
      plankIndex += 1;
    }

    // Subtle staggered plank end joints
    g.fillStyle(PALETTE.floorEdgeSide, 0.1);
    for (let row = 0; row < 12; row += 1) {
      const py = fy + row * plankHeight;
      if (py >= fy + fh) break;
      const jointX = fx + ((row * 137 + 90) % (fw - 80)) + 40;
      g.fillRect(jointX, py, 1, Math.min(plankHeight, fy + fh - py));
    }

    // 3. Front cut-away diorama floor slab edge
    g.fillStyle(PALETTE.floorEdgeFront, 1);
    g.fillRect(
      fx - wallThickness,
      fy + fh,
      fw + wallThickness * 2,
      slabThickness
    );
    g.fillStyle(PALETTE.floorEdgeSide, 0.65);
    g.fillRect(fx, fy + fh, fw, 3);

    // 4. Back wall
    g.fillStyle(PALETTE.wallMain, 1);
    g.fillRect(fx, wallTopY, fw, backWallHeight);

    // Subtle upper architectural frieze & baseboard
    g.fillStyle(PALETTE.wallMainTrim, 0.45);
    g.fillRect(fx, wallTopY, fw, 14);
    g.fillStyle(PALETTE.baseboard, 1);
    g.fillRect(fx, fy - 12, fw, 12);

    // Back wall top cap
    g.fillStyle(PALETTE.wallCap, 1);
    g.fillRect(
      fx - wallThickness,
      wallTopY - wallThickness,
      fw + wallThickness * 2,
      wallThickness
    );

    // 5. Left side wall (inner visible face + top cap + front bevel)
    g.fillStyle(PALETTE.wallSecondary, 1);
    g.beginPath();
    g.moveTo(fx, wallTopY);
    g.lineTo(fx, fy + fh);
    g.lineTo(fx - wallThickness, fy + fh);
    g.lineTo(fx - wallThickness, wallTopY);
    g.closePath();
    g.fillPath();

    // Inner bevelled shadow strip on left wall
    g.fillStyle(PALETTE.wallCap, 0.42);
    g.fillRect(fx - 7, wallTopY, 7, backWallHeight + fh);

    // Left wall top cap
    g.fillStyle(PALETTE.wallCap, 1);
    g.fillRect(
      fx - wallThickness,
      wallTopY,
      wallThickness,
      fh + backWallHeight
    );

    // 6. Right side wall (inner face + top cap)
    g.fillStyle(PALETTE.wallSecondary, 1);
    g.fillRect(fx + fw, wallTopY, wallThickness, backWallHeight + fh);

    g.fillStyle(PALETTE.wallCap, 0.42);
    g.fillRect(fx + fw, wallTopY, 7, backWallHeight + fh);

    g.fillStyle(PALETTE.wallCap, 1);
    g.fillRect(fx + fw + 7, wallTopY, wallThickness - 7, backWallHeight + fh);

    // Corner junction lines for crisp diorama definition
    g.fillStyle(PALETTE.contactShadow, 0.25);
    g.fillRect(fx, wallTopY, 1, backWallHeight);
    g.fillRect(fx + fw - 1, wallTopY, 1, backWallHeight);
    g.fillRect(fx, fy - 1, fw, 1);
  });
}
