import type { Rect } from './roomTypes.ts';

export type CameraMode = 'overview' | 'inspection';

export type ViewportInsets = {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
};

export type CameraLayoutInput = {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly visualBounds: Rect;
  readonly virtualControlsVisible: boolean;
  readonly inspectionZoom: number | null;
  readonly tutorialActive?: boolean;
};

export type CameraFraming = {
  readonly mode: CameraMode;
  readonly zoom: number;
  readonly overviewZoom: number;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly followPlayer: boolean;
  readonly worldCenterX: number;
  readonly worldCenterY: number;
  readonly deadzoneWidth: number;
  readonly deadzoneHeight: number;
  readonly clampedBounds: Rect | null;
  readonly insets: ViewportInsets;
};

/**
 * Default visual bounds covering the entire 2.5D bedroom diorama:
 * side walls (x: 80..880 + shadow), back wall cap (y: 40), and front slab + shadow (y: 668).
 */
export const BEDROOM_VISUAL_BOUNDS: Rect = {
  x: 78,
  y: 38,
  width: 810,
  height: 632,
};

export const ZOOM_STEP_FACTOR = 1.25;
export const INSPECTION_MAX_ZOOM_ABS = 2.25;

/** HUD/LOG switch to two rows below 760 CSS pixels. Reserve both rows. */
export function getHudTopInset(viewportWidth: number): number {
  return viewportWidth < 760 ? 92 : 62;
}

/**
 * Computes safe screen insets reserved for the HUD header, zoom control pill,
 * movement hint, and mobile touch controls so the overview room never sits behind UI.
 */
export function computeViewportInsets(
  viewportWidth: number,
  viewportHeight: number,
  virtualControlsVisible: boolean
): ViewportInsets {
  const safeW = Math.max(viewportWidth, 1);
  const safeH = Math.max(viewportHeight, 1);
  const top = getHudTopInset(safeW);
  const isCompactPortrait = safeH > safeW && safeW < 640;
  const isCompactLandscape = safeW >= safeH && safeH < 520;

  if (virtualControlsVisible) {
    if (isCompactPortrait) {
      return {
        top,
        bottom: 186,
        left: 12,
        right: 12,
      };
    }
    if (isCompactLandscape) {
      return {
        top,
        bottom: 54,
        left: 118,
        right: 118,
      };
    }
    return {
      top,
      bottom: 174,
      left: 24,
      right: 24,
    };
  }

  if (isCompactLandscape) {
    return {
      top,
      bottom: 54,
      left: 18,
      right: 18,
    };
  }

  return {
    top,
    bottom: 70,
    left: 20,
    right: 20,
  };
}

/**
 * Computes responsive full-room overview framing plus optional inspection zoom limits
 * and clamped follow bounds.
 */
export function computeCameraFraming(input: CameraLayoutInput): CameraFraming {
  const safeW = Math.max(input.viewportWidth, 1);
  const safeH = Math.max(input.viewportHeight, 1);
  const { visualBounds } = input;

  const baseInsets = computeViewportInsets(
    safeW,
    safeH,
    input.virtualControlsVisible
  );
  const insets = {
    ...baseInsets,
    bottom: baseInsets.bottom + (input.tutorialActive ? 96 : 0),
  };

  const availableW = Math.max(safeW - insets.left - insets.right, 64);
  const availableH = Math.max(safeH - insets.top - insets.bottom, 64);

  const rawFitZoom = Math.min(
    availableW / visualBounds.width,
    availableH / visualBounds.height
  );
  const overviewZoom = Math.max(0.2, Math.min(rawFitZoom, 1.65));
  const maxZoom = Math.max(
    overviewZoom * 2.15,
    Math.min(INSPECTION_MAX_ZOOM_ABS, overviewZoom + 1.1)
  );
  const clampedMaxZoom = Math.min(maxZoom, INSPECTION_MAX_ZOOM_ABS);

  const requestedZoom = input.inspectionZoom;
  const isInspecting =
    requestedZoom !== null && requestedZoom > overviewZoom * 1.03;

  const zoom = isInspecting
    ? Math.min(Math.max(requestedZoom, overviewZoom), clampedMaxZoom)
    : overviewZoom;

  const mode: CameraMode = isInspecting ? 'inspection' : 'overview';

  const visualCenterX = visualBounds.x + visualBounds.width / 2;
  const visualCenterY = visualBounds.y + visualBounds.height / 2;

  // Screen center of the unobstructed gameplay rectangle
  const safeScreenCenterX = insets.left + availableW / 2;
  const safeScreenCenterY = insets.top + availableH / 2;

  // Offset worldCenter so visualCenter lands squarely in safeScreenCenter
  const worldCenterX = visualCenterX + (safeW / 2 - safeScreenCenterX) / zoom;
  const worldCenterY = visualCenterY + (safeH / 2 - safeScreenCenterY) / zoom;

  let clampedBounds: Rect | null = null;
  if (mode === 'inspection') {
    const displayW = safeW / zoom;
    const displayH = safeH / zoom;
    const inspectionPad = 24;
    const boundsW = Math.max(visualBounds.width + inspectionPad * 2, displayW);
    const boundsH = Math.max(visualBounds.height + inspectionPad * 2, displayH);

    clampedBounds = {
      x: visualCenterX - boundsW / 2,
      y: visualCenterY - boundsH / 2,
      width: boundsW,
      height: boundsH,
    };
  }

  return {
    mode,
    zoom,
    overviewZoom,
    minZoom: overviewZoom,
    maxZoom: clampedMaxZoom,
    followPlayer: mode === 'inspection',
    worldCenterX,
    worldCenterY,
    deadzoneWidth: Math.round((safeW / zoom) * 0.2),
    deadzoneHeight: Math.round((safeH / zoom) * 0.2),
    clampedBounds,
    insets,
  };
}

/**
 * Steps inspection zoom in or out, returning `null` when returning to overview mode.
 */
export function stepInspectionZoom(
  currentTargetZoom: number | null,
  direction: 'in' | 'out',
  overviewZoom: number,
  maxZoom: number
): number | null {
  const base = currentTargetZoom ?? overviewZoom;
  if (direction === 'in') {
    const next = Math.min(base * ZOOM_STEP_FACTOR, maxZoom);
    return next > overviewZoom * 1.03 ? next : null;
  }

  const next = base / ZOOM_STEP_FACTOR;
  if (next <= overviewZoom * 1.04) {
    return null;
  }
  return next;
}

/**
 * Smoothly interpolates camera zoom toward the target value.
 */
export function interpolateCameraZoom(
  currentZoom: number,
  targetZoom: number,
  deltaSeconds: number,
  speed = 10
): number {
  const dt = Math.max(0, Math.min(deltaSeconds, 0.1));
  const t = Math.min(1, speed * dt);
  const next = currentZoom + (targetZoom - currentZoom) * t;
  return Math.abs(targetZoom - next) < 0.002 ? targetZoom : next;
}
