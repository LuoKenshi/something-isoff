import type { ProceduralGraphics } from './proceduralPrimitives.ts';

/** Shared upright/tilted ceramic silhouette; the contact shadow stays on the desk. */
export function drawMug(
  g: ProceduralGraphics,
  x: number,
  y: number,
  scale = 1,
  tilted = false
): void {
  g.fillStyle(0x151719, 0.32);
  g.fillEllipse(x - (tilted ? 5 * scale : 0), y + scale, 23 * scale, 7 * scale);
  g.save();
  g.translateCanvas(x, y);
  g.scaleCanvas(scale, scale);
  if (tilted) {
    g.translateCanvas(-3, -4);
    g.rotateCanvas(-Math.PI * 0.38);
  }
  g.fillStyle(0xe8ddd0, 1);
  g.fillEllipse(10, -9, 12, 13);
  g.fillStyle(0x856754, 1);
  g.fillEllipse(11, -9, 6, 7);
  g.fillStyle(0xe8ddd0, 1);
  g.fillRoundedRect(-8, -17, 16, 17, 3);
  g.fillEllipse(0, -1, 16, 5);
  g.fillStyle(0xb5aaa0, 1);
  g.fillRoundedRect(4, -15, 4, 14, 2);
  g.fillStyle(0xfff3df, 1);
  g.fillEllipse(0, -17, 17, 7);
  // A41 keeps the coffee plane attached to the tipped mug instead of spilling.
  g.fillStyle(0x4b2f20, 1);
  g.fillEllipse(0, -17, 12, 4);
  g.fillStyle(0xb98b5b, 0.9);
  g.fillEllipse(-2, -18, 5, 1);
  g.fillStyle(0xffffff, 0.55);
  g.fillRoundedRect(-5, -12, 2, 8, 1);
  g.restore();
}

/** Open spread has two separate pages and a spine; closed book has a readable cover. */
export function drawDeskNotebook(
  g: ProceduralGraphics,
  x: number,
  y: number,
  width: number,
  height: number,
  open: boolean,
  page = 1,
  turnProgress = 1
): void {
  g.fillStyle(0x151719, 0.3);
  g.fillRect(x + 2, y + 3, width, height);
  g.fillStyle(0x856754, 1);
  g.fillRoundedRect(x, y, width, height, 2);
  if (!open) {
    g.fillStyle(0x9aafd6, 1);
    g.fillRect(x + width * 0.15, y + height * 0.16, width * 0.7, height * 0.12);
    g.fillStyle(0x151719, 0.7);
    g.fillRect(x + 2, y + 2, 2, height - 4);
    return;
  }
  g.fillStyle(0xf2ead7, 1);
  g.fillRect(x + 2, y + 2, width / 2 - 3, height - 4);
  g.fillRect(x + width / 2 + 1, y + 2, width / 2 - 3, height - 4);
  g.fillStyle(0x856754, 0.65);
  g.fillRect(x + width / 2 - 1, y + 2, 2, height - 4);
  // Small world view uses varied line lengths; inspection adds actual readable text.
  if (width < 80)
    for (let side = 0; side < 2; side++)
      for (let row = 0; row < 3; row++) {
        g.fillStyle(0x514a42, 0.8);
        g.fillRect(
          x + 4 + (side * width) / 2,
          y + 5 + (row * (height - 10)) / 3,
          width * (0.2 + ((page + row + side) % 3) * 0.05),
          1
        );
      }
  if (turnProgress < 1) {
    const fold = Math.cos(turnProgress * Math.PI) * (width / 2 - 3);
    g.fillStyle(0xe0d5bf, 0.98);
    g.beginPath();
    g.moveTo(x + width / 2, y + 2);
    g.lineTo(
      x + width / 2 + fold,
      y + 2 - Math.sin(turnProgress * Math.PI) * 5
    );
    g.lineTo(x + width / 2 + fold, y + height - 2);
    g.lineTo(x + width / 2, y + height - 2);
    g.closePath();
    g.fillPath();
  }
}
