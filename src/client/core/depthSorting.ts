import type { RenderLayer } from './roomTypes.ts';

export const LAYER_BASE_DEPTH: Readonly<Record<RenderLayer, number>> = {
  floor: 0,
  rug: 20,
  wall: 100,
  shadow: 200,
  entity: 1000,
  foreground: 5000,
  hud: 10000,
};

/**
 * Computes deterministic render depth using ground-contact Y for dynamic sorting
 * on the entity layer and fixed base depths for structural layers.
 */
export function computeRenderDepth(
  layer: RenderLayer,
  groundY: number,
  depthOffset = 0
): number {
  const base = LAYER_BASE_DEPTH[layer];
  if (layer === 'entity' || layer === 'shadow') {
    return base + groundY + depthOffset;
  }
  return base + depthOffset;
}
