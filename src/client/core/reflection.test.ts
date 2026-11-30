import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BEDROOM_MIRROR_CONFIG,
  computeMirrorReflectionState,
  projectIntoMirror,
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
      assert.ok(Math.abs(next.worldX - previous.worldX - next.scale) < 1e-9);
      if (previous.visible !== next.visible) {
        const visible = previous.visible ? previous : next;
        const glass = BEDROOM_MIRROR_CONFIG.glassRect;
        const overlap =
          Math.min(visible.worldX + 18 * visible.scale, glass.x + glass.width) -
          Math.max(visible.worldX - 18 * visible.scale, glass.x);
        assert.ok(
          overlap <= next.scale + 1e-9,
          'visibility changes only once the figure has passed the glass edge'
        );
      }
      previous = next;
    }
    let previousScale = Infinity;
    for (const y of [194, 210, 299, 300, 301, 400, 500, 640]) {
      const state = computeMirrorReflectionState(
        { x: 576, y },
        'n',
        true,
        BEDROOM_MIRROR_CONFIG
      );
      assert.equal(
        state.visible,
        true,
        `reflection remains visible at depth ${y}`
      );
      assert.ok(state.scale < previousScale);
      assert.equal(
        state.alpha,
        0.86,
        'distance must not make a normal reflection disappear'
      );
      previousScale = state.scale;
    }
  });

  await it('uses the same perspective for lateral position and size, and only reflects the front half-space', () => {
    for (const y of [194, 300, 640]) {
      const left = projectIntoMirror({ x: 556, y }, 0);
      const right = projectIntoMirror({ x: 596, y }, 0);
      assert.ok(Math.abs(right.x - left.x - 40 * left.scale) < 1e-9);
      const head = projectIntoMirror({ x: 576, y }, 64);
      const feet = projectIntoMirror({ x: 576, y }, 0);
      assert.ok(Math.abs(feet.y - head.y - 64 * feet.scale) < 1e-9);
    }
    assert.equal(
      computeMirrorReflectionState(
        { x: 576, y: 179 },
        'n',
        true,
        BEDROOM_MIRROR_CONFIG
      ).visible,
      false
    );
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
