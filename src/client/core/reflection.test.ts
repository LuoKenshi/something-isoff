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

  await it('shows and clamps reflection inside mirror glass when player enters observation zone', () => {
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
