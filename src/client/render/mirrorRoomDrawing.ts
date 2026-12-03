import type * as Phaser from 'phaser';
import { drawFigure } from './figureDrawing.ts';
import { toCardinalFacing } from '../core/movement.ts';
import type { CharacterPose } from '../core/characterPose.ts';
import { clipToMirror, type MirrorSurface } from '../core/mirrorRoom.ts';
import { PALETTE } from '../core/palette.ts';
import {
  BEDROOM_MIRROR_CONFIG,
  type MirrorReflectionConfig,
  type MirrorReflectionState,
} from '../core/reflection.ts';
import type { Rect } from '../core/roomTypes.ts';
import type { Point2D } from '../core/roomTypes.ts';

function fillPolygon(
  g: Phaser.GameObjects.Graphics,
  points: readonly Point2D[]
): void {
  const first = points[0];
  if (!first) return;
  g.beginPath();
  g.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i++) {
    const point = points[i];
    if (point) g.lineTo(point.x, point.y);
  }
  g.closePath();
  g.fillPath();
}

export function drawMirrorSurfaces(
  g: Phaser.GameObjects.Graphics,
  surfaces: readonly MirrorSurface[]
): void {
  for (const surface of surfaces) {
    g.fillStyle(surface.color, 1);
    fillPolygon(g, surface.points);
  }
}

export function reflectedGroundY(
  state: MirrorReflectionState,
  config: MirrorReflectionConfig = BEDROOM_MIRROR_CONFIG
): number {
  const optics = config.optics;
  return optics
    ? config.mirrorBaselineY +
        optics.focalLength / state.scale -
        optics.eyeDistance
    : config.mirrorBaselineY;
}

/** Enlarged inspection uses the same aperture/projection and room occlusion. */
export function drawMirrorPreview(
  g: Phaser.GameObjects.Graphics,
  state: MirrorReflectionState,
  surfaces: readonly MirrorSurface[],
  target: Rect,
  pose?: CharacterPose
): void {
  const glass = BEDROOM_MIRROR_CONFIG.glassRect;
  const zoom = Math.min(
    target.width / glass.width,
    target.height / glass.height
  );
  const left = target.x + (target.width - glass.width * zoom) / 2;
  const top = target.y + (target.height - glass.height * zoom) / 2;
  g.fillStyle(PALETTE.woodFront, 1);
  g.fillRect(
    left - 6,
    top - 6,
    glass.width * zoom + 12,
    glass.height * zoom + 12
  );
  g.save();
  g.translateCanvas(left - glass.x * zoom, top - glass.y * zoom);
  g.scaleCanvas(zoom, zoom);
  g.fillStyle(PALETTE.mirrorGlass, 1);
  g.fillRect(glass.x, glass.y, glass.width, glass.height);
  const groundY = reflectedGroundY(state);
  drawMirrorSurfaces(
    g,
    surfaces.filter((s) => s.distance >= groundY)
  );
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
    alpha = state.alpha
  ) => {
    const l = state.worldX + x * state.scale,
      t = state.worldY + y * state.scale;
    const points = clipToMirror(
      [
        { x: l, y: t },
        { x: l + width * state.scale, y: t },
        { x: l + width * state.scale, y: t + height * state.scale },
        { x: l, y: t + height * state.scale },
      ],
      glass
    );
    if (points.length < 3) return;
    g.fillStyle(color, alpha);
    fillPolygon(g, points);
  };
  if (state.visible) {
    if (state.extraFigureVisible) {
      const dx =
        ((state.extraFigureX ?? state.worldX + 9) - state.worldX) / state.scale;
      rect(dx - 8, -42, 16, 26, 0x10141c);
      rect(dx - 6, -55, 12, 13, 0x10141c);
    }
    const coat =
      state.appearanceVariant === 'crimson-coat'
        ? 0xb54848
        : state.appearanceVariant === 'tall-crest'
          ? 0x436a6e
          : PALETTE.playerCoat;
    drawFigure(
      (points, color) => {
        const clipped = clipToMirror(
          points.map((p) => ({
            x: state.worldX + p.x * state.scale,
            y: state.worldY + p.y * state.scale,
          })),
          glass
        );
        if (clipped.length < 3) return;
        g.fillStyle(color, state.alpha);
        fillPolygon(g, clipped);
      },
      toCardinalFacing(state.facing),
      pose,
      coat
    );
    if (state.appearanceVariant === 'hat') {
      rect(-13, -56, 26, 4, PALETTE.darkDetail);
      rect(-8, -68, 16, 12, PALETTE.darkDetail);
    } else if (state.appearanceVariant === 'tall-crest')
      rect(-6, -72, 12, 16, 0x28363c);
  }
  drawMirrorSurfaces(
    g,
    surfaces.filter((s) => s.distance < groundY)
  );
  g.restore();
}
