import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BEDROOM_MIRROR_CONFIG,
  computeMirrorReflectionState,
  mirrorFacingAcrossWall,
} from './reflection.ts';

void describe('reflection', async () => {
  await it('mirrors player facing across the back wall plane', () => {
    assert.equal(mirrorFacingAcrossWall('n'), 's');
    assert.equal(mirrorFacingAcrossWall('s'), 'n');
    assert.equal(mirrorFacingAcrossWall('ne'), 'se');
    assert.equal(mirrorFacingAcrossWall('e'), 'e');
    assert.equal(mirrorFacingAcrossWall('w'), 'w');
  });

  await it('shows reflection near the mirror and hides it outside its viewing area', () => {
    const inside = computeMirrorReflectionState(
      { x: 576, y: 210 },
      'n',
      true,
      BEDROOM_MIRROR_CONFIG
    );
    assert.equal(inside.visible, true);
    assert.equal(inside.facing, 's');
    assert.equal(inside.isMoving, true);
    assert.ok(
      inside.worldX >= BEDROOM_MIRROR_CONFIG.glassRect.x &&
        inside.worldX <=
          BEDROOM_MIRROR_CONFIG.glassRect.x +
            BEDROOM_MIRROR_CONFIG.glassRect.width
    );

    const outside = computeMirrorReflectionState(
      { x: 400, y: 400 },
      'n',
      true,
      BEDROOM_MIRROR_CONFIG
    );
    assert.equal(outside.visible, false);
    assert.equal(outside.isMoving, false);
    assert.equal(outside.alpha, 0);
  });

  await it('moves continuously through both glass edges instead of sticking or popping off', () => {
    let previous = computeMirrorReflectionState(
      { x: 480, y: 210 },
      'e',
      true,
      BEDROOM_MIRROR_CONFIG
    );
    for (let x = 481; x <= 680; x++) {
      const next = computeMirrorReflectionState(
        { x, y: 210 },
        'e',
        true,
        BEDROOM_MIRROR_CONFIG
      );
      assert.ok(Math.abs(next.worldX - previous.worldX - 0.42) < 1e-9);
      if (previous.visible !== next.visible) {
        const visible = previous.visible ? previous : next;
        const glass = BEDROOM_MIRROR_CONFIG.glassRect;
        const overlap =
          Math.min(visible.worldX + 18 * visible.scale, glass.x + glass.width) -
          Math.max(visible.worldX - 18 * visible.scale, glass.x);
        assert.ok(
          overlap < 0.43,
          'visibility changes only once the figure has passed the glass edge'
        );
      }
      previous = next;
    }
    const nearEnd = computeMirrorReflectionState(
      { x: 576, y: 299.99 },
      's',
      true,
      BEDROOM_MIRROR_CONFIG
    );
    assert.ok(nearEnd.alpha < 0.001, 'depth boundary fades continuously');
  });

  await it('allows selective anomaly overrides without modifying player inputs', () => {
    const overridden = computeMirrorReflectionState(
      { x: 576, y: 210 },
      'n',
      false,
      BEDROOM_MIRROR_CONFIG,
      { facing: 'n', isMoving: true }
    );
    assert.equal(overridden.visible, true);
    assert.equal(overridden.facing, 'n');
    assert.equal(overridden.isMoving, true);
  });
});
