import { BEDROOM_ROOM } from '../core/bedroomRoom.ts';
import { createDefaultObjectState } from '../core/objectState.ts';
import { getObjectVisualRect } from '../core/interaction.ts';
import type { AnomalyVisualOverrides } from '../core/anomalyTypes.ts';
import type { RoomObjectDefinition } from '../core/roomTypes.ts';
import type { RuntimeObjectState } from '../core/objectState.ts';
import type { ProceduralGraphics } from './proceduralPrimitives.ts';
import { drawFigure } from './figureDrawing.ts';
import { PALETTE } from '../core/palette.ts';

/** Same authored furniture silhouettes as the room; TV itself stays dark to avoid recursion. */
export function drawBroadcastRoom(
  g: ProceduralGraphics,
  x: number,
  y: number,
  w: number,
  h: number,
  overrides: AnomalyVisualOverrides | undefined,
  channelZero: boolean,
  drawObject: (
    g: ProceduralGraphics,
    def: RoomObjectDefinition,
    state: RuntimeObjectState
  ) => void
): void {
  const snap =
    overrides?.tvFeedOverride === 'frozen-room'
      ? overrides.tvFrozenSnapshot
      : overrides?.tvRoomSnapshot;
  g.save();
  g.translateCanvas(x, y);
  g.scaleCanvas(w / 810, h / 632);
  g.translateCanvas(-78, -38);
  g.fillStyle(PALETTE.wallMain, 1);
  g.fillRect(78, 38, 810, 142);
  g.fillStyle(PALETTE.floorBase, 1);
  g.fillRect(78, 180, 810, 490);
  g.fillStyle(PALETTE.wallCap, 1);
  g.fillRect(78, 172, 810, 8);
  g.lineStyle(1, PALETTE.floorPlankHighlight, 0.45);
  for (let row = 0; row < 15; row++) {
    const fy = 190 + row * 32;
    g.beginPath();
    g.moveTo(78, fy);
    g.lineTo(888, fy);
    g.strokePath();
    for (let col = 0; col < 6; col++) {
      const fx = 100 + col * 150 + (row % 2) * 60;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx, fy + 30);
      g.strokePath();
    }
  }
  const figure = (px: number, py: number, scale: number, stranger: boolean) => {
    g.fillStyle(0x151719, 0.3);
    g.fillEllipse(px, py, 32 * scale, 8 * scale);
    drawFigure(
      (points, color) => {
        g.fillStyle(color, 1);
        g.beginPath();
        points.forEach((p, i) => {
          if (i === 0) g.moveTo(px + p.x * scale, py + p.y * scale);
          else g.lineTo(px + p.x * scale, py + p.y * scale);
        });
        g.closePath();
        g.fillPath();
      },
      's',
      undefined,
      PALETTE.playerCoat,
      stranger
    );
  };
  const playerY = snap?.playerY ?? 460;
  let playerDrawn = false;
  const objects = [...BEDROOM_ROOM.objects].sort(
    (a, b) =>
      (a.kind === 'rug' ? -1 : a.groundPosition.y) -
      (b.kind === 'rug' ? -1 : b.groundPosition.y)
  );
  for (const def of objects) {
    if (
      !channelZero &&
      !playerDrawn &&
      def.kind !== 'rug' &&
      def.groundPosition.y > playerY
    ) {
      if (snap) figure(snap.playerX, playerY, 1, false);
      playerDrawn = true;
    }
    if (!channelZero && def.id === overrides?.tvMissingFurnitureId) continue;
    const rect = getObjectVisualRect(def);
    const state = createDefaultObjectState(BEDROOM_ROOM, def.id);
    const liveState: RuntimeObjectState = {
      ...state,
      ...(def.kind === 'wardrobe'
        ? { isOpen: snap?.wardrobeOpen ?? false }
        : {}),
      ...(def.kind === 'lamp' ? { isOn: snap?.lampOn ?? true } : {}),
      ...(def.kind === 'television' ? { isOn: false } : {}),
    };
    g.save();
    g.translateCanvas(rect.x, rect.y);
    drawObject(g, def, liveState);
    g.restore();
  }
  if (channelZero) {
    figure(400, 450, 1.8, false);
    figure(260, 460, 1.9, true);
  } else if (!playerDrawn && snap) figure(snap.playerX, playerY, 1, false);
  g.restore();
}
