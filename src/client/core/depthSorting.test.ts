import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeRenderDepth } from './depthSorting.ts';

void describe('depthSorting', async () => {
  await it('orders structural layers from floor up to hud', () => {
    const layers = [
      computeRenderDepth('floor', 0),
      computeRenderDepth('rug', 420),
      computeRenderDepth('wall', 180),
      computeRenderDepth('shadow', 300),
      computeRenderDepth('entity', 300),
      computeRenderDepth('foreground', 0),
      computeRenderDepth('hud', 0),
    ];

    for (let i = 1; i < layers.length; i += 1) {
      const prev = layers[i - 1];
      const curr = layers[i];
      assert.ok(prev !== undefined && curr !== undefined && prev < curr);
    }
  });

  await it('sorts entities by ground-contact Y with optional depthOffset tie-breakers', () => {
    const wardrobeDepth = computeRenderDepth('entity', 368, 0);
    const playerBehind = computeRenderDepth('entity', 290, 0);
    const playerInFront = computeRenderDepth('entity', 395, 0);

    assert.ok(playerBehind < wardrobeDepth);
    assert.ok(playerInFront > wardrobeDepth);

    const tableDepth = computeRenderDepth('entity', 236, 0);
    const lampOnTableDepth = computeRenderDepth('entity', 238, 4);
    assert.ok(lampOnTableDepth > tableDepth);
  });
});
