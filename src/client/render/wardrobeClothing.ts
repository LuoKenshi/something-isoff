import type { ProceduralGraphics } from './proceduralPrimitives.ts';

/** Shared silhouettes for the world cabinet and enlarged inspection. */
export function drawWardrobeClothing(
  g: ProceduralGraphics,
  x: number,
  y: number,
  w: number,
  h: number,
  floating = false,
  variant: 0 | 1 | 2 = 0,
  floatFrame = 0
): void {
  const floatY = floating ? Math.sin((floatFrame * Math.PI) / 2) * 0.04 : 0;
  const polygon = (
    points: readonly (readonly [number, number])[],
    color: number
  ): void => {
    g.fillStyle(color, 1);
    g.beginPath();
    points.forEach(([px, py], i) => {
      if (i === 0) g.moveTo(x + px * w, y + (py + floatY) * h);
      else g.lineTo(x + px * w, y + (py + floatY) * h);
    });
    g.closePath();
    g.fillPath();
  };
  if (!floating) {
    g.fillStyle(0xb1a48a, 1);
    g.fillRect(x + w * 0.05, y + h * 0.12, w * 0.9, Math.max(1, h * 0.025));
    for (const center of [0.28, 0.73]) {
      g.lineStyle(Math.max(1, w * 0.018), 0xc5b7a1, 1);
      g.beginPath();
      g.moveTo(x + center * w, y + h * 0.12);
      g.lineTo(x + center * w, y + h * 0.18);
      g.lineTo(x + (center - 0.13) * w, y + h * 0.26);
      g.lineTo(x + (center + 0.13) * w, y + h * 0.26);
      g.lineTo(x + center * w, y + h * 0.18);
      g.strokePath();
    }
  }
  // Shirt: neckline, short sleeves, torso; a jacket variant adds a visible opening.
  polygon(
    [
      [0.12, 0.25],
      [0.22, 0.23],
      [0.24, 0.28],
      [0.32, 0.28],
      [0.34, 0.23],
      [0.43, 0.25],
      [0.5, 0.39],
      [0.4, 0.44],
      [0.37, 0.37],
      [0.37, 0.65],
      [0.18, 0.65],
      [0.18, 0.37],
      [0.15, 0.44],
      [0.05, 0.39],
    ],
    variant === 1 ? 0x9e665c : variant === 2 ? 0x799c80 : 0x7396b2
  );
  if (variant === 1) {
    polygon(
      [
        [0.27, 0.29],
        [0.3, 0.29],
        [0.32, 0.65],
        [0.25, 0.65],
      ],
      0x303941
    );
  }
  // Trousers have two separate legs and a dark gap between them.
  polygon(
    [
      [0.57, 0.27],
      [0.88, 0.27],
      [0.87, 0.68],
      [0.75, 0.68],
      [0.73, 0.44],
      [0.7, 0.68],
      [0.58, 0.68],
    ],
    variant === 2 ? 0xb28a60 : 0x67717c
  );
  g.fillStyle(0x333d48, 1);
  g.fillRect(x + w * 0.57, y + h * (0.27 + floatY), w * 0.31, h * 0.045);
  // Shelf and folded fabric with contrasting fold edges.
  g.fillStyle(0x695749, 1);
  g.fillRect(x + w * 0.05, y + h * 0.92, w * 0.9, h * 0.035);
  for (let i = 0; i < 3; i++) {
    g.fillStyle(i === 1 ? 0x9b7c69 : 0x8c9c96, 1);
    g.fillRect(
      x + w * (variant === 2 ? 0.52 : 0.13),
      y + h * (0.87 - i * 0.055),
      w * 0.34,
      h * 0.05
    );
    g.fillStyle(0xc1b49f, 0.6);
    g.fillRect(
      x + w * (variant === 2 ? 0.54 : 0.15),
      y + h * (0.87 - i * 0.055),
      w * 0.28,
      Math.max(1, h * 0.012)
    );
  }
  if (floating) {
    g.fillStyle(0x05090e, 0.7);
    g.fillEllipse(x + w * 0.28, y + h * 0.72, w * 0.3, h * 0.035);
    g.fillEllipse(x + w * 0.73, y + h * 0.74, w * 0.27, h * 0.035);
  }
}
