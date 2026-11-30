import type { FacingDirection } from './movement.ts';
import type { Point2D, Rect } from './roomTypes.ts';

export type MirrorReflectionConfig = {
  readonly mirrorCenterX: number;
  readonly mirrorBaselineY: number;
  readonly glassRect: Rect;
  readonly observationZone: Rect;
};

export type MirrorAppearanceVariant = 'hat' | 'crimson-coat' | 'tall-crest';

export type MirrorReflectionState = {
  readonly visible: boolean;
  readonly worldX: number;
  readonly worldY: number;
  readonly facing: FacingDirection;
  readonly isMoving: boolean;
  readonly scale: number;
  readonly alpha: number;
  readonly armWaveAngle?: number;
  readonly appearanceVariant?: MirrorAppearanceVariant;
  readonly extraFigureVisible?: boolean;
  readonly extraFigureX?: number;
};

/**
 * Optional override hook so future Phase 3 anomaly behaviors can alter
 * reflection movement, facing, visibility, or scale without touching player physics.
 */
export type ReflectionOverride = Partial<MirrorReflectionState>;

export const BEDROOM_MIRROR_CONFIG: MirrorReflectionConfig = {
  mirrorCenterX: 576,
  mirrorBaselineY: 180,
  // Matches the inner glass area of the wall mirror at (576, 180), size 54x86, elevation 18
  // Visual image top-left: x = 576 - 27 = 549, y = (180 - 18) - 86 = 76; glass inset (6, 6, 38, 70)
  glassRect: {
    x: 555,
    y: 82,
    width: 38,
    height: 70,
  },
  observationZone: {
    x: 515,
    y: 180,
    width: 124,
    height: 120,
  },
};

/**
 * Mirrors the player's facing direction across a back-wall mirror plane.
 * Looking north into the mirror makes the reflection look south back at you.
 */
export function mirrorFacingAcrossWall(
  facing: FacingDirection
): FacingDirection {
  switch (facing) {
    case 'n':
      return 's';
    case 'ne':
      return 'se';
    case 'nw':
      return 'sw';
    case 's':
      return 'n';
    case 'se':
      return 'ne';
    case 'sw':
      return 'nw';
    case 'e':
      return 'e';
    case 'w':
      return 'w';
  }
}

/**
 * Computes the normal reflection state for the character when standing in the
 * mirror's observation zone, mapped cleanly into the clipped mirror glass bounds.
 */
export function computeMirrorReflectionState(
  playerGround: Point2D,
  playerFacing: FacingDirection,
  isMoving: boolean,
  config: MirrorReflectionConfig,
  override?: ReflectionOverride
): MirrorReflectionState {
  const zone = config.observationZone;
  const glass = config.glassRect;
  const offsetX = (playerGround.x - config.mirrorCenterX) * 0.42;
  // Keep moving behind the frame; clamping the centre makes the figure stick
  // to the glass edge while the player walks past it. The renderer clips it.
  const worldX = config.mirrorCenterX + offsetX;

  // Distance from the wall scales and shifts the reflection slightly deeper into the glass
  const distFromWall = Math.max(0, playerGround.y - config.mirrorBaselineY);
  const depthFactor = Math.min(distFromWall / 120, 1);
  const scale = 0.86 - depthFactor * 0.14;
  const worldY = glass.y + glass.height - 4 - depthFactor * 14;
  const halfFigureWidth = 18 * scale;
  const depthAlpha = Math.max(
    0,
    Math.min(1, (zone.y + zone.height - playerGround.y) / 16)
  );
  const inZone =
    playerGround.y >= zone.y &&
    depthAlpha > 0 &&
    worldX + halfFigureWidth > glass.x &&
    worldX - halfFigureWidth < glass.x + glass.width;

  const baseState: MirrorReflectionState = {
    visible: inZone,
    worldX,
    worldY,
    facing: mirrorFacingAcrossWall(playerFacing),
    isMoving: inZone && isMoving,
    scale,
    alpha: inZone ? (0.72 - depthFactor * 0.14) * depthAlpha : 0,
  };

  if (override === undefined) {
    return baseState;
  }

  return {
    ...baseState,
    ...override,
  };
}
