import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_MOVEMENT_CONFIG,
  normalizeAnalogInput,
  resolveMovementVector,
  stepMovementVelocity,
  toCardinalFacing,
  vectorToFacingDirection,
  type FacingDirection,
} from './movement.ts';

void describe('movement', async () => {
  await it('normalizes diagonal digital movement to unit length', () => {
    const vec = resolveMovementVector(
      {
        left: false,
        right: true,
        up: true,
        down: false,
        analogX: 0,
        analogY: 0,
      },
      0.16
    );

    const magnitude = Math.hypot(vec.x, vec.y);
    assert.ok(Math.abs(magnitude - 1) < 1e-6);
    assert.ok(Math.abs(vec.x - Math.SQRT1_2) < 1e-6);
    assert.ok(Math.abs(vec.y + Math.SQRT1_2) < 1e-6);
  });

  await it('cancels simultaneous opposing digital directions cleanly', () => {
    const vec = resolveMovementVector(
      {
        left: true,
        right: true,
        up: true,
        down: false,
        analogX: 0,
        analogY: 0,
      },
      0.16
    );

    assert.equal(vec.x, 0);
    assert.equal(vec.y, -1);

    const stopped = resolveMovementVector(
      {
        left: true,
        right: true,
        up: true,
        down: true,
        analogX: 0.8,
        analogY: 0,
      },
      0.16
    );

    // Simultaneous cancelling keys fall back cleanly to analog or zero when digital sum is 0
    assert.ok(Math.hypot(stopped.x, stopped.y) <= 1);
  });

  await it('applies radial dead zone and clamps analog magnitude to 1', () => {
    const insideDeadZone = normalizeAnalogInput(0.1, 0.1, 0.2);
    assert.equal(insideDeadZone.x, 0);
    assert.equal(insideDeadZone.y, 0);
    assert.equal(insideDeadZone.magnitude, 0);

    const clamped = normalizeAnalogInput(2.5, -2.5, 0.2);
    assert.ok(Math.abs(clamped.magnitude - 1) < 1e-6);
    assert.ok(Math.abs(Math.hypot(clamped.x, clamped.y) - 1) < 1e-6);

    const nonFinite = normalizeAnalogInput(Number.NaN, 0.5, 0.16);
    assert.equal(nonFinite.x, 0);
    assert.equal(nonFinite.y, 0);
  });

  await it('resolves 8-way compass facing and cardinal fallback accurately', () => {
    assert.equal(vectorToFacingDirection(1, 0, 's'), 'e');
    assert.equal(vectorToFacingDirection(1, 1, 's'), 'se');
    assert.equal(vectorToFacingDirection(0, 1, 'n'), 's');
    assert.equal(vectorToFacingDirection(-1, 1, 'n'), 'sw');
    assert.equal(vectorToFacingDirection(-1, 0, 's'), 'w');
    assert.equal(vectorToFacingDirection(-1, -1, 's'), 'nw');
    assert.equal(vectorToFacingDirection(0, -1, 's'), 'n');
    assert.equal(vectorToFacingDirection(1, -1, 's'), 'ne');
    assert.equal(vectorToFacingDirection(0, 0, 'nw'), 'nw');

    assert.equal(toCardinalFacing('ne'), 'n');
    assert.equal(toCardinalFacing('sw'), 's');
    assert.equal(toCardinalFacing('e'), 'e');
    assert.equal(toCardinalFacing('w'), 'w');
  });

  await it('accelerates toward maxSpeed and stops cleanly when input releases', () => {
    const activeInput = {
      left: false,
      right: true,
      up: false,
      down: true,
      analogX: 0,
      analogY: 0,
    };

    let vx = 0;
    let vy = 0;
    const facing: FacingDirection = 's';
    for (let i = 0; i < 30; i += 1) {
      const step = stepMovementVelocity(
        vx,
        vy,
        activeInput,
        facing,
        1 / 60,
        DEFAULT_MOVEMENT_CONFIG
      );
      vx = step.vx;
      vy = step.vy;
    }

    const speed = Math.hypot(vx, vy);
    assert.ok(Math.abs(speed - DEFAULT_MOVEMENT_CONFIG.maxSpeed) < 1);

    const idleInput = {
      left: false,
      right: false,
      up: false,
      down: false,
      analogX: 0,
      analogY: 0,
    };

    for (let i = 0; i < 30; i += 1) {
      const step = stepMovementVelocity(
        vx,
        vy,
        idleInput,
        'se',
        1 / 60,
        DEFAULT_MOVEMENT_CONFIG
      );
      vx = step.vx;
      vy = step.vy;
    }

    assert.equal(vx, 0);
    assert.equal(vy, 0);
  });
});
