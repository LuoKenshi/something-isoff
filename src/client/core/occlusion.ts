import type { OcclusionConfig, Point2D, Rect } from './roomTypes.ts';
import { rectsOverlap } from './roomValidation.ts';

export type OcclusionTarget = {
  readonly id: string;
  readonly groundY: number;
  readonly groundX: number;
  readonly config: OcclusionConfig;
};

/**
 * Resolves the world-space occlusion test rectangle for an object.
 */
export function resolveOcclusionZoneRect(target: OcclusionTarget): Rect {
  return {
    x:
      target.groundX +
      target.config.zone.offsetX -
      target.config.zone.width / 2,
    y:
      target.groundY +
      target.config.zone.offsetY -
      target.config.zone.height / 2,
    width: target.config.zone.width,
    height: target.config.zone.height,
  };
}

/**
 * Determines whether the character is visually obstructed by a given object.
 * The character must be strictly behind the object's ground anchor (`playerGround.y < target.groundY`)
 * and the character's visual silhouette must overlap the object's occlusion zone.
 */
export function isCharacterOccludedBy(
  playerGround: Point2D,
  playerVisualSize: { readonly width: number; readonly height: number },
  target: OcclusionTarget
): boolean {
  if (!target.config.enabled) {
    return false;
  }

  // Only occlude when the character is behind the object's depth anchor
  if (playerGround.y >= target.groundY) {
    return false;
  }

  const playerVisualRect: Rect = {
    x: playerGround.x - playerVisualSize.width / 2,
    y: playerGround.y - playerVisualSize.height,
    width: playerVisualSize.width,
    height: playerVisualSize.height,
  };

  const zoneRect = resolveOcclusionZoneRect(target);
  return rectsOverlap(playerVisualRect, zoneRect);
}

/**
 * Smoothly steps an object's opacity toward its target alpha to avoid abrupt popping or flicker.
 */
export function stepOcclusionAlpha(
  currentAlpha: number,
  occluded: boolean,
  fadedAlpha: number,
  deltaSeconds: number,
  fadeSpeed = 7.5
): number {
  const target = occluded ? fadedAlpha : 1;
  const clampedDt = Math.max(0, Math.min(deltaSeconds, 0.1));
  const step = Math.min(1, fadeSpeed * clampedDt);
  const next = currentAlpha + (target - currentAlpha) * step;
  return Math.abs(target - next) < 0.005 ? target : next;
}
