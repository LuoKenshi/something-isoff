import type { ProceduralGraphics } from './proceduralPrimitives.ts';

/** A quiet inhabited skyline; no random details that could become false clues. */
export function drawExterior(
  g: ProceduralGraphics,
  x: number,
  y: number,
  w: number,
  h: number,
  pane: number,
  inverted: boolean,
  moon: boolean
): void {
  g.save();
  g.translateCanvas(x, y);
  if (inverted) {
    g.translateCanvas(w, h);
    g.rotateCanvas(Math.PI);
  }
  g.fillStyle(0x50647b, 1);
  g.fillRect(0, 0, w, h);
  g.fillStyle(0x718394, 1);
  g.fillRect(0, h * 0.36, w, h * 0.64);
  g.fillStyle(0xdce4df, 0.6);
  for (let i = 0; i < 7; i++)
    g.fillRect(
      3 + ((i * 13 + pane * 7) % Math.max(1, w - 6)),
      3 + (i % 3) * 4,
      0.6,
      0.6
    );
  g.fillStyle(0xabb7bd, 0.25);
  g.fillEllipse(w * 0.35, h * 0.3, w * 0.5, 3);
  if (moon) {
    g.fillStyle(0xf5f2d8, 1);
    g.fillCircle(w * 0.65, 11, 5.5);
    g.fillStyle(0xbfc5bf, 0.45);
    g.fillCircle(w * 0.65 + 1, 10, 1.5);
    g.fillCircle(w * 0.65 - 2, 13, 0.8);
  }
  // Two ridgelines and varied roofs, chimneys, glazing and warm occupied windows.
  for (let layer = 0; layer < 2; layer++) {
    g.fillStyle(layer === 0 ? 0x627b7c : 0x425a64, 1);
    g.beginPath();
    g.moveTo(0, h);
    for (let i = 0; i <= 6; i++)
      g.lineTo(
        (i * w) / 6,
        h * (0.53 + layer * 0.12) + Math.sin(i * 1.6 + pane) * 4
      );
    g.lineTo(w, h);
    g.closePath();
    g.fillPath();
  }
  for (let i = 0; i < 3; i++) {
    const bx = 2 + (i * (w - 4)) / 3,
      bw = (w - 7) / 3,
      by = h * (0.64 + (i % 2) * 0.1);
    g.fillStyle(i % 2 === 0 ? 0x354652 : 0x465362, 1);
    g.fillRect(bx, by, bw, h - by);
    g.fillStyle(0x283744, 1);
    g.beginPath();
    g.moveTo(bx - 1, by);
    g.lineTo(bx + bw * 0.45, by - 5);
    g.lineTo(bx + bw + 1, by);
    g.closePath();
    g.fillPath();
    g.fillRect(bx + bw * 0.7, by - 5, 2, 5);
    for (let row = 0; row < 2; row++)
      for (let col = 0; col < 2; col++) {
        g.fillStyle(
          (row + i + col + pane) % 3 === 0 ? 0xd9bd80 : 0x7b929c,
          0.85
        );
        g.fillRect(bx + 3 + (col * (bw - 5)) / 2, by + 3 + row * 6, 2, 3);
      }
  }
  g.fillStyle(0x243e44, 1);
  g.fillRect(w * 0.77, h * 0.8, 1, h * 0.2);
  g.beginPath();
  g.moveTo(w * 0.77 - 4, h * 0.87);
  g.lineTo(w * 0.77, h * 0.67);
  g.lineTo(w * 0.77 + 4, h * 0.87);
  g.closePath();
  g.fillPath();
  g.restore();
}
