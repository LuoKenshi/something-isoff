import { PALETTE } from '../core/palette.ts';
import type { CardinalFacing } from '../core/movement.ts';
import type { Point2D } from '../core/roomTypes.ts';
import type { CharacterPose } from '../core/characterPose.ts';

export type FigurePainter = (points: readonly Point2D[], color: number) => void;

/** Vector version of the cached player parts, for close-ups and small broadcasts. */
export function drawFigure(
  paint: FigurePainter,
  facing: CardinalFacing,
  pose?: CharacterPose,
  coat: number = PALETTE.playerCoat,
  stranger = false
): void {
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: number,
    part?: {
      readonly y: number;
      readonly rotation: number;
      readonly scaleY: number;
    },
    pivotY = y
  ) => {
    const angle = part?.rotation ?? 0;
    const points = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ].map((p) => {
      const px = p.x - w / 2;
      const py = (y - pivotY + p.y) * (part?.scaleY ?? 1);
      return {
        x: x + w / 2 + px * Math.cos(angle) - py * Math.sin(angle),
        y: (part?.y ?? pivotY) + px * Math.sin(angle) + py * Math.cos(angle),
      };
    });
    paint(points, color);
  };
  const side = facing === 'e' || facing === 'w';
  const lx = side ? -3 : -8,
    rx = side ? 1 : 2;
  box(lx, -18, 6, 14, PALETTE.playerPants, pose?.leftLeg, -18);
  box(rx, -18, 6, 14, PALETTE.playerPants, pose?.rightLeg, -18);
  box(lx - 1, -5, 8, 5, PALETTE.playerShoes, pose?.leftLeg, -18);
  box(rx - 1, -5, 8, 5, PALETTE.playerShoes, pose?.rightLeg, -18);
  const torsoY = (pose?.torso.y ?? -16) - 26;
  const half = side ? 7 : 11;
  paint(
    [
      { x: -half + 2, y: torsoY + 2 },
      { x: half - 2, y: torsoY + 2 },
      { x: half, y: torsoY + 25 },
      { x: -half, y: torsoY + 25 },
    ],
    stranger ? 0x171d26 : coat
  );
  box(
    half - 5,
    torsoY + 6,
    4,
    18,
    stranger ? 0x242d38 : PALETTE.playerCoatShadow
  );
  box(
    -half + 3,
    torsoY,
    half * 2 - 6,
    5,
    stranger ? 0x686f76 : PALETTE.playerAccent
  );
  if (facing === 's') {
    box(-2, torsoY + 5, 4, 7, PALETTE.playerAccentShadow);
    box(0, torsoY + 12, 0.8, 12, PALETTE.playerCoatShadow);
    box(-7, torsoY + 17, 4, 1, PALETTE.playerCoatShadow);
    box(4, torsoY + 17, 4, 1, PALETTE.playerCoatShadow);
  }
  const arm = (x: number, part: CharacterPose['leftArm'] | undefined) => {
    box(x, -37, 5, 15, stranger ? 0x171d26 : coat, part, -37);
    box(x, -22, 5, 4, stranger ? 0xc5cbc4 : PALETTE.playerSkin, part, -37);
  };
  arm(side ? -4 : -13, pose?.leftArm);
  arm(side ? 1 : 8, pose?.rightArm);
  const headY = (pose?.head.y ?? -40) - 22;
  paint(
    [
      { x: -5, y: headY + 4 },
      { x: 5, y: headY + 4 },
      { x: 7, y: headY + 7 },
      { x: 7, y: headY + 17 },
      { x: 4, y: headY + 20 },
      { x: -4, y: headY + 20 },
      { x: -7, y: headY + 17 },
      { x: -7, y: headY + 7 },
    ],
    stranger ? 0xd5d7c9 : PALETTE.playerSkin
  );
  const hairBottom = headY + (facing === 'n' ? 18 : 9);
  paint(
    [
      { x: -8, y: headY + 6 },
      { x: -5, y: headY + 2 },
      { x: 4, y: headY + 1 },
      { x: 8, y: headY + 5 },
      { x: 7, y: hairBottom - 2 },
      { x: 4, y: hairBottom },
      { x: -5, y: hairBottom - 1 },
    ],
    stranger ? 0x3b434b : PALETTE.playerHair
  );
  if (facing !== 'n') {
    const eyeX = facing === 'w' ? -5 : facing === 'e' ? 4 : -4;
    box(eyeX, headY + 12, 2, 2, PALETTE.darkDetailDeep);
    if (!side) box(3, headY + 12, 2, 2, PALETTE.darkDetailDeep);
    box(side ? eyeX : -2, headY + 17, 3, 0.8, PALETTE.playerAccentShadow);
  }
}
