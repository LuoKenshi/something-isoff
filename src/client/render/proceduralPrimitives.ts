import type * as Phaser from 'phaser';
import { PALETTE } from '../core/palette.ts';

export type ProceduralGraphics = {
  save(): unknown;
  restore(): unknown;
  translateCanvas(x: number, y: number): unknown;
  scaleCanvas(x: number, y: number): unknown;
  rotateCanvas(radians: number): unknown;
  fillStyle(color: number, alpha?: number): unknown;
  lineStyle(lineWidth: number, color: number, alpha?: number): unknown;
  fillRect(x: number, y: number, width: number, height: number): unknown;
  strokeRect(x: number, y: number, width: number, height: number): unknown;
  fillRoundedRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radius?: number
  ): unknown;
  fillCircle(x: number, y: number, radius: number): unknown;
  fillEllipse(x: number, y: number, width: number, height: number): unknown;
  beginPath(): unknown;
  moveTo(x: number, y: number): unknown;
  lineTo(x: number, y: number): unknown;
  closePath(): unknown;
  fillPath(): unknown;
  strokePath(): unknown;
};

export type BoxColors = {
  readonly top: number;
  readonly front: number;
  readonly side: number;
  readonly highlight?: number;
};

export type ObliqueBoxParams = {
  readonly x: number;
  readonly bottomY: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly colors: BoxColors;
  readonly bevelRatio?: number;
};

/**
 * Ensures a cached texture is built at most once per key.
 */
export function ensureCachedTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (g: Phaser.GameObjects.Graphics) => void
): string {
  if (scene.textures.exists(key)) {
    return key;
  }

  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  // Bake at 2x once, preserving logical image dimensions and world geometry.
  const density = 2;
  graphics.scaleCanvas(density, density);
  draw(graphics);
  const pixelWidth = Math.ceil(width) * density;
  const pixelHeight = Math.ceil(height) * density;
  graphics.generateTexture(key, pixelWidth, pixelHeight);
  const frame = scene.textures.getFrame(key);
  frame.source.resolution = density;
  frame.setTrim(
    Math.ceil(width),
    Math.ceil(height),
    0,
    0,
    pixelWidth,
    pixelHeight
  );
  graphics.destroy();
  return key;
}

/**
 * Draws a flat-shaded 3/4 oblique prism with distinct top, front, and right-side faces.
 * Top-left key light convention: top is brightest, front is mid-tone, right side is shadowed.
 */
export function drawObliqueBox(
  g: ProceduralGraphics,
  params: ObliqueBoxParams
): void {
  const { x, bottomY, width, depth, height, colors } = params;
  const bevel = Math.min(Math.max(width * (params.bevelRatio ?? 0.12), 4), 14);
  const sideDepth = Math.min(depth * 0.35, 14);

  const left = x;
  const right = x + width;
  const frontWidth = Math.max(width - bevel, 2);
  const frontTopY = bottomY - height;
  const backTopY = frontTopY - depth;

  // Top face
  g.fillStyle(colors.top, 1);
  g.beginPath();
  g.moveTo(left, frontTopY);
  g.lineTo(left + bevel * 0.55, backTopY);
  g.lineTo(right, backTopY);
  g.lineTo(right, frontTopY - sideDepth);
  g.lineTo(left + frontWidth, frontTopY);
  g.closePath();
  g.fillPath();

  // Front face
  g.fillStyle(colors.front, 1);
  g.fillRect(left, frontTopY, frontWidth, height);

  // Restrained material detail stays inside the existing physical silhouette.
  if (colors.front === PALETTE.woodFront && frontWidth > 14 && height > 8) {
    g.lineStyle(0.6, PALETTE.woodDark, 0.2);
    for (let row = 6; row < height - 2; row += 8) {
      g.beginPath();
      g.moveTo(left + 3, frontTopY + row);
      g.lineTo(left + frontWidth * 0.55, frontTopY + row - 1);
      g.lineTo(left + frontWidth - 3, frontTopY + row);
      g.strokePath();
    }
  }
  if (colors.front === PALETTE.fabricFront && height > 6) {
    g.lineStyle(0.7, PALETTE.fabricTop, 0.6);
    g.strokeRect(
      left + 2,
      frontTopY + 2,
      Math.max(1, frontWidth - 4),
      height - 4
    );
  }

  // Right side face
  g.fillStyle(colors.side, 1);
  g.beginPath();
  g.moveTo(left + frontWidth, frontTopY);
  g.lineTo(right, frontTopY - sideDepth);
  g.lineTo(right, bottomY - sideDepth);
  g.lineTo(left + frontWidth, bottomY);
  g.closePath();
  g.fillPath();

  // Crisp subtle edge highlight along front lip
  if (colors.highlight !== undefined) {
    g.lineStyle(1, colors.highlight, 0.35);
    g.beginPath();
    g.moveTo(left + 1, frontTopY + 0.5);
    g.lineTo(left + frontWidth, frontTopY + 0.5);
    g.strokePath();
  }
}

/**
 * Draws a pair or set of simple tapered/rectangular furniture legs.
 */
export function drawFurnitureLegs(
  g: ProceduralGraphics,
  legs: ReadonlyArray<{
    readonly x: number;
    readonly topY: number;
    readonly width: number;
    readonly height: number;
    readonly color: number;
  }>
): void {
  for (const leg of legs) {
    g.fillStyle(leg.color, 1);
    g.fillRect(leg.x, leg.topY, leg.width, leg.height);
  }
}

/**
 * Draws a raised flat panel (e.g. door inset, drawer front, screen bezel).
 */
export function drawVerticalPanel(
  g: ProceduralGraphics,
  x: number,
  y: number,
  width: number,
  height: number,
  fillColor: number,
  trimColor?: number,
  alpha = 1
): void {
  g.fillStyle(fillColor, alpha);
  g.fillRect(x, y, width, height);
  if (trimColor !== undefined) {
    g.lineStyle(1, trimColor, 0.55);
    g.strokeRect(
      x + 0.5,
      y + 0.5,
      Math.max(width - 1, 1),
      Math.max(height - 1, 1)
    );
  }
}

/**
 * Draws a low-poly faceted cylinder (ellipse top + shaded body).
 */
export function drawObliqueCylinder(
  g: ProceduralGraphics,
  centerX: number,
  bottomY: number,
  radiusX: number,
  radiusY: number,
  height: number,
  topColor: number,
  frontColor: number,
  sideColor: number
): void {
  const topY = bottomY - height;

  // Body
  g.fillStyle(frontColor, 1);
  g.fillRect(centerX - radiusX, topY, radiusX * 2, height);

  // Right shadow half for 3D cylindrical read
  g.fillStyle(sideColor, 0.65);
  g.fillRect(centerX + radiusX * 0.15, topY, radiusX * 0.85, height);

  // Bottom ellipse cap
  g.fillStyle(frontColor, 1);
  g.fillEllipse(centerX, bottomY, radiusX * 2, radiusY * 2);
  g.fillStyle(sideColor, 0.45);
  g.fillEllipse(centerX + radiusX * 0.2, bottomY, radiusX * 1.4, radiusY * 1.6);

  // Top ellipse cap
  g.fillStyle(topColor, 1);
  g.fillEllipse(centerX, topY, radiusX * 2, radiusY * 2);
}

/**
 * Draws a soft contact shadow polygon/ellipse using the palette shadow color.
 */
export function drawContactShadow(
  g: ProceduralGraphics,
  centerX: number,
  centerY: number,
  width: number,
  height: number,
  alpha = 0.24
): void {
  g.fillStyle(PALETTE.contactShadow, alpha);
  g.fillEllipse(centerX, centerY, width, height);
}
