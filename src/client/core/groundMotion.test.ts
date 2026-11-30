import assert from 'node:assert/strict';
import { it } from 'node:test';
import { measureGroundMotion } from './groundMotion.ts';

void it('counts resolved movement, not held input into furniture or teleporting', () => {
  const start = { x: 400, y: 400 };
  assert.equal(measureGroundMotion(start, start, 1 / 60, 195).isMoving, false);
  assert.deepEqual(
    measureGroundMotion(start, { x: 403, y: 400 }, 1 / 60, 195),
    { distance: 3, isMoving: true }
  );
  assert.deepEqual(
    measureGroundMotion(start, { x: 600, y: 210 }, 1 / 60, 195),
    { distance: 0, isMoving: false }
  );
  assert.equal(
    measureGroundMotion(start, { x: 403, y: 400 }, 0, 195).distance,
    0
  );
  assert.equal(measureGroundMotion(null, start, 1 / 60, 195).distance, 0);
});
