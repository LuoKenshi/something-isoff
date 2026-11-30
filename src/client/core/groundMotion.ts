import type { Point2D } from './roomTypes.ts';

/** Measure resolved physics movement, excluding resets/teleports and paused frames. */
export function measureGroundMotion(
  previous: Point2D | null,
  current: Point2D,
  deltaSeconds: number,
  maxSpeed: number
): { readonly distance: number; readonly isMoving: boolean } {
  if (previous === null || deltaSeconds <= 0)
    return { distance: 0, isMoving: false };
  const distance = Math.hypot(current.x - previous.x, current.y - previous.y);
  const dt = Math.min(deltaSeconds, 0.1);
  if (distance > maxSpeed * dt + 2) return { distance: 0, isMoving: false };
  return { distance, isMoving: distance / dt > 4 };
}
