import type { AnomalyVisualOverrides } from './anomalyTypes.ts';
import type { RuntimeObjectState } from './objectState.ts';
import { PALETTE } from './palette.ts';
import {
  projectIntoMirror,
  type MirrorReflectionConfig,
} from './reflection.ts';
import type { Point2D, Rect, RoomDefinition } from './roomTypes.ts';
import { footprintToWorldRect } from './roomValidation.ts';
import { BED_EXTENSION_LENGTH } from './roomPhysics.ts';

export type MirrorSurface = {
  readonly points: readonly Point2D[];
  readonly color: number;
  readonly distance: number;
};

/** Clip projected polygons to the aperture, also used by the enlarged inspection. */
export function clipToMirror(
  points: readonly Point2D[],
  rect: Rect
): Point2D[] {
  let result = [...points];
  for (const [axis, edge, sign] of [
    ['x', rect.x, 1],
    ['x', rect.x + rect.width, -1],
    ['y', rect.y, 1],
    ['y', rect.y + rect.height, -1],
  ] satisfies readonly (readonly ['x' | 'y', number, number])[]) {
    const input = result;
    result = [];
    let previous = input.at(-1);
    if (previous === undefined) break;
    for (const current of input) {
      const beforeInside = (previous[axis] - edge) * sign >= 0;
      const inside = (current[axis] - edge) * sign >= 0;
      if (inside !== beforeInside) {
        const t = (edge - previous[axis]) / (current[axis] - previous[axis]);
        result.push({
          x: previous.x + (current.x - previous.x) * t,
          y: previous.y + (current.y - previous.y) * t,
        });
      }
      if (inside) result.push(current);
      previous = current;
    }
  }
  return result;
}

/** Fixed-eye 2.5D geometry: furniture is viewed from its mirror-facing side.
 * Back-wall fixtures are coplanar with the mirror and cannot reflect into it.
 * This deliberately uses opaque furniture, never the accessibility fade alpha.
 */
export function buildMirrorRoomSurfaces(
  room: RoomDefinition,
  config: MirrorReflectionConfig,
  getState: (id: string) => RuntimeObjectState,
  overrides?: AnomalyVisualOverrides
): MirrorSurface[] {
  const surfaces: MirrorSurface[] = [];
  const face = (
    vertices: readonly (readonly [number, number, number])[],
    color: number,
    distance: number
  ) => {
    const points = clipToMirror(
      vertices.map(([x, y, z]) => projectIntoMirror({ x, y }, z, config)),
      config.glassRect
    );
    if (points.length >= 3) surfaces.push({ points, color, distance });
  };
  const box = (
    rect: Rect,
    bottom: number,
    top: number,
    color: number,
    distance: number
  ) => {
    const x = rect.x,
      r = x + rect.width,
      y = rect.y,
      b = y + rect.height;
    // Far face, sides, top, and near face, in painter order from the mirror eye.
    face(
      [
        [x, b, bottom],
        [r, b, bottom],
        [r, b, top],
        [x, b, top],
      ],
      color,
      distance
    );
    face(
      [
        [x, y, bottom],
        [x, b, bottom],
        [x, b, top],
        [x, y, top],
      ],
      PALETTE.woodSide,
      distance
    );
    face(
      [
        [r, b, bottom],
        [r, y, bottom],
        [r, y, top],
        [r, b, top],
      ],
      PALETTE.woodSide,
      distance
    );
    face(
      [
        [x, y, top],
        [r, y, top],
        [r, b, top],
        [x, b, top],
      ],
      color,
      distance
    );
    face(
      [
        [x, y, bottom],
        [r, y, bottom],
        [r, y, top],
        [x, y, top],
      ],
      color,
      distance
    );
  };
  const floor = room.dimensions.floorBounds;
  face(
    [
      [floor.x, floor.y, 0],
      [floor.x + floor.width, floor.y, 0],
      [floor.x + floor.width, floor.y + floor.height, 0],
      [floor.x, floor.y + floor.height, 0],
    ],
    PALETTE.floorBase,
    Infinity
  );
  for (const obj of room.objects) {
    if (obj.layer === 'wall') continue;
    const state = getState(obj.id);
    const position =
      obj.kind === 'chair'
        ? (overrides?.chairPosition ?? obj.groundPosition)
        : obj.groundPosition;
    const distance = position.y;
    const rect = obj.footprint
      ? footprintToWorldRect(position.x, position.y, obj.footprint)
      : {
          x: position.x - obj.visualSize.width / 2,
          y: position.y - obj.visualSize.height,
          width: obj.visualSize.width,
          height: obj.visualSize.height,
        };
    if (obj.kind === 'rug') {
      face(
        [
          [rect.x, rect.y, 0.1],
          [rect.x + rect.width, rect.y, 0.1],
          [rect.x + rect.width, rect.y + rect.height, 0.1],
          [rect.x, rect.y + rect.height, 0.1],
        ],
        PALETTE.fabricFront,
        Infinity
      );
    } else if (obj.kind === 'desk' || obj.kind === 'bedside_table') {
      const top = obj.kind === 'desk' ? 38 : 30;
      if (obj.kind === 'bedside_table')
        box(rect, 0, top, PALETTE.woodFront, distance);
      else {
        box(rect, top - 5, top, PALETTE.woodTop, distance);
        for (const x of [rect.x + 3, rect.x + rect.width - 8])
          for (const y of [rect.y + 3, rect.y + rect.height - 8])
            box(
              { x, y, width: 5, height: 5 },
              0,
              top - 5,
              PALETTE.woodSide,
              distance
            );
        const mugs = overrides?.deskMugCount ?? 1;
        const swap = overrides?.deskArrangement === 1;
        box(
          {
            x: position.x + (swap ? 14 : -37),
            y: position.y - 34,
            width: 26,
            height: 17,
          },
          top,
          top + 2,
          state.deskFocus === 'notebook'
            ? PALETTE.clockFace
            : PALETTE.woodFront,
          distance - 0.05
        );
        for (let i = 0; i < mugs; i++)
          box(
            {
              x: position.x + (swap ? -29 : 27) - i * 15,
              y: position.y - 18,
              width: 7,
              height: 7,
            },
            top,
            top + 9,
            PALETTE.pillow,
            distance - 0.1
          );
      }
    } else if (obj.kind === 'chair') {
      if (overrides?.chairEmptyHidden) continue;
      const lift = overrides?.chairElevationOffset ?? 0;
      box(rect, lift + 16, lift + 22, PALETTE.fabricFront, distance);
      // Facing north puts the backrest on the south side; reversal stays authored.
      const facing = overrides?.chairFacingDir ?? 'n';
      const side = facing === 'e' || facing === 'w';
      const back = side
        ? {
            x: facing === 'e' ? rect.x : rect.x + rect.width - 4,
            y: rect.y,
            width: 4,
            height: rect.height,
          }
        : {
            ...rect,
            y: facing === 's' ? rect.y : rect.y + rect.height - 4,
            height: 4,
          };
      box(back, lift + 48, lift + 54, PALETTE.woodTop, distance);
      box(back, lift + 27, lift + 31, PALETTE.woodFront, distance);
      for (let i = 0; i < 4; i++) {
        const slat = side
          ? { ...back, y: back.y + (i * (back.height - 3)) / 3, height: 3 }
          : { ...back, x: back.x + (i * (back.width - 3)) / 3, width: 3 };
        box(slat, lift + 20, lift + 49, PALETTE.woodSide, distance);
      }
      for (const x of [rect.x + 3, rect.x + rect.width - 7])
        box(
          { x, y: rect.y + 3, width: 4, height: rect.height - 6 },
          lift,
          lift + 16,
          PALETTE.darkDetail,
          distance
        );
    } else if (obj.kind === 'wardrobe') {
      box(rect, 0, 105, PALETTE.woodFront, distance);
      // The doors face away from the mirror; opening exposes their side edges.
      if (state.isOpen)
        for (const x of [rect.x - 12, rect.x + rect.width])
          box(
            { x, y: rect.y + rect.height - 2, width: 12, height: 4 },
            4,
            100,
            PALETTE.woodSide,
            distance
          );
    } else if (obj.kind === 'bed') {
      const length = overrides?.bedImpossibleExtended
        ? rect.height + BED_EXTENSION_LENGTH
        : rect.height;
      box({ ...rect, height: length }, 0, 20, PALETTE.woodSide, distance);
      box({ ...rect, height: length }, 20, 29, PALETTE.fabricFront, distance);
      box({ ...rect, height: 6 }, 0, 48, PALETTE.woodFront, distance);
      const pillowHeight = overrides?.bedPillowFloating
        ? 48
        : state.pillowLifted
          ? 37
          : 30;
      box(
        { x: rect.x + 20, y: rect.y + 14, width: rect.width - 40, height: 24 },
        pillowHeight,
        pillowHeight + 6,
        PALETTE.pillow,
        distance - 0.1
      );
    } else if (obj.kind === 'television') {
      box(rect, 0, 24, PALETTE.woodFront, distance);
      box(
        { x: position.x - 43, y: rect.y + 5, width: 86, height: 7 },
        28,
        75,
        PALETTE.darkDetail,
        distance
      );
    } else if (obj.kind === 'lamp') {
      box(
        { x: position.x - 3, y: position.y - 7, width: 6, height: 6 },
        30,
        51,
        PALETTE.darkDetail,
        distance
      );
      box(
        { x: position.x - 13, y: position.y - 15, width: 26, height: 18 },
        51,
        65,
        state.isOn || overrides?.lampUnpoweredGlow
          ? PALETTE.playerAccent
          : PALETTE.pillow,
        distance
      );
    }
  }
  return surfaces.sort((a, b) => b.distance - a.distance);
}
