import type { FacingDirection } from './movement.ts';
import type { Point2D, Rect } from './roomTypes.ts';

export type MirrorReflectionConfig = {
  readonly mirrorCenterX: number;
  readonly mirrorBaselineY: number;
  readonly glassRect: Rect;
  readonly observationZone: Rect;
  /** Fixed virtual eye behind the glass; observationZone is only for evidence. */
  readonly optics?: {
    readonly focalLength: number;
    readonly eyeDistance: number;
    readonly eyeHeight: number;
    readonly horizonY: number;
  };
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
  optics: { focalLength: 105, eyeDistance: 120, eyeHeight: 50, horizonY: 110 },
};

/** Perspective through the mirror plane. Height is above the ground, not screen Y. */
export function projectIntoMirror(
  ground: Point2D,
  height: number,
  config: MirrorReflectionConfig = BEDROOM_MIRROR_CONFIG
): { readonly x: number; readonly y: number; readonly scale: number } {
  const optics = config.optics ?? {
    focalLength: 105,
    eyeDistance: 120,
    eyeHeight: 50,
    horizonY: config.glassRect.y + config.glassRect.height * 0.4,
  };
  const distance = Math.max(0, ground.y - config.mirrorBaselineY);
  const scale = optics.focalLength / (optics.eyeDistance + distance);
  return {
    x: config.mirrorCenterX + (ground.x - config.mirrorCenterX) * scale,
    y: optics.horizonY + (optics.eyeHeight - height) * scale,
    scale,
  };
}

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

/** Close observation is evidence only when a normal silhouette could be seen. */
export function canObserveMirror(
  ground: Point2D,
  inspectingMirror: boolean,
  config: MirrorReflectionConfig = BEDROOM_MIRROR_CONFIG
): boolean {
  const zone = config.observationZone;
  const close =
    inspectingMirror ||
    (ground.x >= zone.x &&
      ground.x <= zone.x + zone.width &&
      ground.y >= zone.y &&
      ground.y <= zone.y + zone.height);
  return (
    close && computeMirrorReflectionState(ground, 'n', false, config).visible
  );
}

/**
 * A normal reflection exists anywhere in front of the mirror when its projected
 * silhouette intersects the glass. Evidence dwell/range is a separate game rule.
 */
export function computeMirrorReflectionState(
  playerGround: Point2D,
  playerFacing: FacingDirection,
  isMoving: boolean,
  config: MirrorReflectionConfig,
  override?: ReflectionOverride
): MirrorReflectionState {
  const glass = config.glassRect;
  const {
    x: worldX,
    y: worldY,
    scale,
  } = projectIntoMirror(playerGround, 0, config);
  const halfFigureWidth = 18 * scale;
  const inZone =
    playerGround.y >= config.mirrorBaselineY &&
    worldY > glass.y &&
    worldY - 64 * scale < glass.y + glass.height &&
    worldX + halfFigureWidth > glass.x &&
    worldX - halfFigureWidth < glass.x + glass.width;

  const baseState: MirrorReflectionState = {
    visible: inZone,
    worldX,
    worldY,
    facing: mirrorFacingAcrossWall(playerFacing),
    isMoving: inZone && isMoving,
    scale,
    alpha: inZone ? 0.86 : 0,
  };

  if (override === undefined) {
    return baseState;
  }

  return {
    ...baseState,
    ...override,
  };
}
