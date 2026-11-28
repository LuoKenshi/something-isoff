import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isCharacterOccludedBy,
  stepOcclusionAlpha,
  type OcclusionTarget,
} from './occlusion.ts';

const WARDROBE_TARGET: OcclusionTarget = {
  id: 'wardrobe',
  groundX: 152,
  groundY: 368,
  config: {
    enabled: true,
    fadedAlpha: 0.5,
    zone: {
      offsetX: 0,
      offsetY: -94,
      width: 92,
      height: 92,
    },
  },
};

const PLAYER_VISUAL = { width: 34, height: 64 };

void describe('occlusion', async () => {
  await it('occludes when player is behind the ground anchor and overlaps the occlusion zone', () => {
    const occluded = isCharacterOccludedBy(
      { x: 150, y: 310 },
      PLAYER_VISUAL,
      WARDROBE_TARGET
    );
    assert.equal(occluded, true);
  });

  await it('does not occlude when player is in front of the ground anchor', () => {
    const occluded = isCharacterOccludedBy(
      { x: 150, y: 375 },
      PLAYER_VISUAL,
      WARDROBE_TARGET
    );
    assert.equal(occluded, false);
  });

  await it('does not occlude when player is far outside the occlusion zone', () => {
    const occluded = isCharacterOccludedBy(
      { x: 340, y: 300 },
      PLAYER_VISUAL,
      WARDROBE_TARGET
    );
    assert.equal(occluded, false);
  });

  await it('smoothly interpolates alpha toward target and back to 1.0', () => {
    let alpha = 1;
    for (let i = 0; i < 40; i += 1) {
      alpha = stepOcclusionAlpha(alpha, true, 0.5, 1 / 60);
    }
    assert.ok(alpha >= 0.49 && alpha <= 0.52);

    for (let i = 0; i < 40; i += 1) {
      alpha = stepOcclusionAlpha(alpha, false, 0.5, 1 / 60);
    }
    assert.ok(alpha >= 0.99 && alpha <= 1);
  });
});
