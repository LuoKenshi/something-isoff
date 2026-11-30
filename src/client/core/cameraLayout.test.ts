import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BEDROOM_VISUAL_BOUNDS,
  computeCameraFraming,
  computeViewportInsets,
  interpolateCameraZoom,
  stepInspectionZoom,
} from './cameraLayout.ts';

function assertFullRoomFitsViewport(
  viewportWidth: number,
  viewportHeight: number,
  virtualControlsVisible: boolean
): void {
  const framing = computeCameraFraming({
    viewportWidth,
    viewportHeight,
    visualBounds: BEDROOM_VISUAL_BOUNDS,
    virtualControlsVisible,
    inspectionZoom: null,
  });

  assert.equal(framing.mode, 'overview');
  assert.equal(framing.followPlayer, false);
  assert.equal(framing.clampedBounds, null);

  // Project visual bounds corners into screen coordinates via Phaser's camera math:
  // screenPos = viewportCenter + (worldPos - worldCenter) * zoom
  const leftScreen =
    viewportWidth / 2 +
    (BEDROOM_VISUAL_BOUNDS.x - framing.worldCenterX) * framing.zoom;
  const rightScreen =
    viewportWidth / 2 +
    (BEDROOM_VISUAL_BOUNDS.x +
      BEDROOM_VISUAL_BOUNDS.width -
      framing.worldCenterX) *
      framing.zoom;
  const topScreen =
    viewportHeight / 2 +
    (BEDROOM_VISUAL_BOUNDS.y - framing.worldCenterY) * framing.zoom;
  const bottomScreen =
    viewportHeight / 2 +
    (BEDROOM_VISUAL_BOUNDS.y +
      BEDROOM_VISUAL_BOUNDS.height -
      framing.worldCenterY) *
      framing.zoom;

  assert.ok(
    leftScreen >= framing.insets.left - 0.5,
    `${viewportWidth}x${viewportHeight}: left ${leftScreen} < inset ${framing.insets.left}`
  );
  assert.ok(
    rightScreen <= viewportWidth - framing.insets.right + 0.5,
    `${viewportWidth}x${viewportHeight}: right ${rightScreen} > max ${viewportWidth - framing.insets.right}`
  );
  assert.ok(
    topScreen >= framing.insets.top - 0.5,
    `${viewportWidth}x${viewportHeight}: top ${topScreen} < inset ${framing.insets.top}`
  );
  assert.ok(
    bottomScreen <= viewportHeight - framing.insets.bottom + 0.5,
    `${viewportWidth}x${viewportHeight}: bottom ${bottomScreen} > max ${viewportHeight - framing.insets.bottom}`
  );
}

void describe('cameraLayout', async () => {
  await it('reserves both HUD rows at intermediate widths and short landscape sizes', () => {
    for (const [width, height] of [
      [663, 580],
      [740, 390],
      [390, 844],
    ]) {
      assert.ok(width !== undefined && height !== undefined);
      for (const touch of [false, true]) {
        assert.ok(computeViewportInsets(width, height, touch).top >= 90);
        assertFullRoomFitsViewport(width, height, touch);
      }
    }
  });
  await it('fits the full room cleanly within safe insets across all representative desktop & mobile viewports', () => {
    // Desktop viewports (virtual controls hidden)
    assertFullRoomFitsViewport(1920, 1080, false);
    assertFullRoomFitsViewport(1366, 768, false);
    assertFullRoomFitsViewport(800, 600, false);

    // Mobile portrait & landscape viewports (virtual controls visible)
    assertFullRoomFitsViewport(390, 844, true);
    assertFullRoomFitsViewport(360, 800, true);
    assertFullRoomFitsViewport(844, 390, true);
  });

  await it('supports inspection zoom with bounded follow and resets cleanly to overview', () => {
    const overview = computeCameraFraming({
      viewportWidth: 390,
      viewportHeight: 844,
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible: true,
      inspectionZoom: null,
    });

    const zoomedIn = stepInspectionZoom(
      null,
      'in',
      overview.overviewZoom,
      overview.maxZoom
    );
    assert.ok(zoomedIn !== null && zoomedIn > overview.overviewZoom);

    const inspection = computeCameraFraming({
      viewportWidth: 390,
      viewportHeight: 844,
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible: true,
      inspectionZoom: zoomedIn,
    });

    assert.equal(inspection.mode, 'inspection');
    assert.equal(inspection.followPlayer, true);
    assert.ok(inspection.clampedBounds !== null);
    assert.ok(inspection.zoom <= overview.maxZoom);

    // Stepping back out returns cleanly to overview (null)
    const zoomedOut = stepInspectionZoom(
      zoomedIn,
      'out',
      overview.overviewZoom,
      overview.maxZoom
    );
    assert.equal(zoomedOut, null);
  });

  await it('clamps extreme inspection zoom requests to maxZoom and interpolates smoothly', () => {
    const framing = computeCameraFraming({
      viewportWidth: 1366,
      viewportHeight: 768,
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible: false,
      inspectionZoom: 99,
    });

    assert.equal(framing.mode, 'inspection');
    assert.equal(framing.zoom, framing.maxZoom);

    let zoom = framing.overviewZoom;
    for (let i = 0; i < 60; i += 1) {
      zoom = interpolateCameraZoom(zoom, framing.maxZoom, 1 / 60);
    }
    assert.equal(zoom, framing.maxZoom);
  });

  await it('recalculates overview framing accurately on viewport resize/orientation change', () => {
    const portrait = computeCameraFraming({
      viewportWidth: 390,
      viewportHeight: 844,
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible: true,
      inspectionZoom: null,
    });

    const landscape = computeCameraFraming({
      viewportWidth: 844,
      viewportHeight: 390,
      visualBounds: BEDROOM_VISUAL_BOUNDS,
      virtualControlsVisible: true,
      inspectionZoom: null,
    });

    assert.notEqual(portrait.zoom, landscape.zoom);
    assert.equal(portrait.mode, 'overview');
    assert.equal(landscape.mode, 'overview');
  });
});
