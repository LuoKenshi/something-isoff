export type FacingDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

export type CardinalFacing = 'n' | 'e' | 's' | 'w';

export type MovementInputState = {
  readonly left: boolean;
  readonly right: boolean;
  readonly up: boolean;
  readonly down: boolean;
  readonly analogX: number;
  readonly analogY: number;
};

export type MovementConfig = {
  readonly maxSpeed: number;
  readonly acceleration: number;
  readonly deceleration: number;
  readonly analogDeadZone: number;
};

export type MovementStepResult = {
  readonly vx: number;
  readonly vy: number;
  readonly isMoving: boolean;
  readonly facing: FacingDirection;
};

export const DEFAULT_MOVEMENT_CONFIG: MovementConfig = {
  maxSpeed: 195,
  acceleration: 1550,
  deceleration: 1850,
  analogDeadZone: 0.16,
};

/**
 * Applies a radial dead zone to analog joystick coordinates and clamps
 * the resulting magnitude to 1.0 so diagonal analog input cannot exceed max speed.
 */
export function normalizeAnalogInput(
  rawX: number,
  rawY: number,
  deadZone: number
): { readonly x: number; readonly y: number; readonly magnitude: number } {
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
    return { x: 0, y: 0, magnitude: 0 };
  }

  const length = Math.hypot(rawX, rawY);
  const clampedDeadZone = Math.min(Math.max(deadZone, 0), 0.95);

  if (length <= clampedDeadZone || length === 0) {
    return { x: 0, y: 0, magnitude: 0 };
  }

  const effectiveLength = Math.min(
    (length - clampedDeadZone) / (1 - clampedDeadZone),
    1
  );
  const nx = rawX / length;
  const ny = rawY / length;

  return {
    x: nx * effectiveLength,
    y: ny * effectiveLength,
    magnitude: effectiveLength,
  };
}

/**
 * Combines digital keyboard flags and analog stick input into a normalised
 * movement intent vector whose length never exceeds 1.0.
 */
export function resolveMovementVector(
  input: MovementInputState,
  analogDeadZone: number
): { readonly x: number; readonly y: number } {
  const digitalX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const digitalY = (input.down ? 1 : 0) - (input.up ? 1 : 0);

  if (digitalX !== 0 || digitalY !== 0) {
    const length = Math.hypot(digitalX, digitalY);
    return {
      x: digitalX / length,
      y: digitalY / length,
    };
  }

  const analog = normalizeAnalogInput(
    input.analogX,
    input.analogY,
    analogDeadZone
  );
  return { x: analog.x, y: analog.y };
}

/**
 * Maps a non-zero 2D movement vector to one of 8 compass directions.
 */
export function vectorToFacingDirection(
  x: number,
  y: number,
  fallback: FacingDirection
): FacingDirection {
  const length = Math.hypot(x, y);
  if (length < 0.05) {
    return fallback;
  }

  const angleDeg = (Math.atan2(y, x) * 180) / Math.PI;
  // Angle 0 = East, 90 = South, -90 = North, +-180 = West
  if (angleDeg >= -22.5 && angleDeg < 22.5) return 'e';
  if (angleDeg >= 22.5 && angleDeg < 67.5) return 'se';
  if (angleDeg >= 67.5 && angleDeg < 112.5) return 's';
  if (angleDeg >= 112.5 && angleDeg < 157.5) return 'sw';
  if (angleDeg >= -67.5 && angleDeg < -22.5) return 'ne';
  if (angleDeg >= -112.5 && angleDeg < -67.5) return 'n';
  if (angleDeg >= -157.5 && angleDeg < -112.5) return 'nw';
  return 'w';
}

/**
 * Reduces an 8-way facing direction to the primary 4-way visual sprite orientation.
 */
export function toCardinalFacing(facing: FacingDirection): CardinalFacing {
  switch (facing) {
    case 'n':
    case 'ne':
    case 'nw':
      return 'n';
    case 's':
    case 'se':
    case 'sw':
      return 's';
    case 'e':
      return 'e';
    case 'w':
      return 'w';
  }
}

/**
 * Advances velocity in a frame-rate-independent manner with responsive
 * acceleration and crisp stopping.
 */
export function stepMovementVelocity(
  currentVx: number,
  currentVy: number,
  input: MovementInputState,
  currentFacing: FacingDirection,
  deltaSeconds: number,
  config: MovementConfig
): MovementStepResult {
  const dt = Math.max(0, Math.min(deltaSeconds, 0.1));
  const intent = resolveMovementVector(input, config.analogDeadZone);
  const hasInput = intent.x !== 0 || intent.y !== 0;

  const targetVx = intent.x * config.maxSpeed;
  const targetVy = intent.y * config.maxSpeed;
  const rate = hasInput ? config.acceleration : config.deceleration;
  const maxDelta = rate * dt;

  const diffX = targetVx - currentVx;
  const diffY = targetVy - currentVy;
  const diffLength = Math.hypot(diffX, diffY);

  let nextVx = targetVx;
  let nextVy = targetVy;
  if (diffLength > maxDelta && diffLength > 0) {
    const scale = maxDelta / diffLength;
    nextVx = currentVx + diffX * scale;
    nextVy = currentVy + diffY * scale;
  }

  if (!hasInput && Math.hypot(nextVx, nextVy) < 2) {
    nextVx = 0;
    nextVy = 0;
  }

  const speed = Math.hypot(nextVx, nextVy);
  const facing = hasInput
    ? vectorToFacingDirection(intent.x, intent.y, currentFacing)
    : currentFacing;

  return {
    vx: nextVx,
    vy: nextVy,
    isMoving: speed > 4,
    facing,
  };
}
