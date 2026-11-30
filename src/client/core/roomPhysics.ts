import type { AnomalyVisualOverrides } from './anomalyTypes.ts';
import type { Point2D, RoomDefinition, Size2D } from './roomTypes.ts';
import {
  rectContainsRect,
  rectsOverlap,
  resolveFootprintWorldRect,
} from './roomValidation.ts';

/** Matches the authored bed extension's ground-contact edge. */
export const BED_EXTENSION_LENGTH = 34;

/** A derived room, never a mutation of the normal baseline or authored manifest. */
export function resolvePhysicalRoom(
  room: RoomDefinition,
  overrides?: AnomalyVisualOverrides
): RoomDefinition {
  return {
    ...room,
    objects: room.objects.map((obj) => {
      if (obj.kind === 'chair') {
        return {
          ...obj,
          groundPosition: overrides?.chairPosition ?? obj.groundPosition,
          footprint: overrides?.chairEmptyHidden ? null : obj.footprint,
        };
      }
      if (
        obj.kind === 'bed' &&
        overrides?.bedImpossibleExtended &&
        obj.footprint
      ) {
        const extension = BED_EXTENSION_LENGTH;
        const points = obj.interaction?.interactionPoints?.map((point) =>
          point.y === obj.groundPosition.y
            ? { ...point, y: point.y + extension }
            : point
        );
        return {
          ...obj,
          groundPosition: {
            ...obj.groundPosition,
            y: obj.groundPosition.y + extension,
          },
          visualSize: {
            ...obj.visualSize,
            height: obj.visualSize.height + extension,
          },
          footprint: {
            ...obj.footprint,
            height: obj.footprint.height + extension,
            offsetY: obj.footprint.offsetY - extension / 2,
          },
          ...(obj.interaction
            ? {
                interaction: {
                  ...obj.interaction,
                  ...(points ? { interactionPoints: points } : {}),
                },
              }
            : {}),
        };
      }
      return obj;
    }),
  };
}

/** Nearest valid feet position when a solid prop appears/extends under the player. */
export function findSafeGroundPosition(
  ground: Point2D,
  size: Size2D,
  room: RoomDefinition
): Point2D {
  const floor = room.dimensions.floorBounds;
  const obstacles = room.objects.flatMap((obj) => {
    const rect = resolveFootprintWorldRect(obj);
    return rect ? [rect] : [];
  });
  const safe = (point: Point2D) => {
    const rect = {
      x: point.x - size.width / 2,
      y: point.y - size.height,
      ...size,
    };
    return (
      rectContainsRect(floor, rect) &&
      !obstacles.some((obstacle) => rectsOverlap(rect, obstacle))
    );
  };
  if (safe(ground)) return ground;
  const xs = [
    ground.x,
    floor.x + size.width / 2,
    floor.x + floor.width - size.width / 2,
  ];
  const ys = [ground.y, floor.y + size.height, floor.y + floor.height];
  for (const obstacle of obstacles) {
    xs.push(
      obstacle.x - size.width / 2 - 0.1,
      obstacle.x + obstacle.width + size.width / 2 + 0.1
    );
    ys.push(obstacle.y - 0.1, obstacle.y + obstacle.height + size.height + 0.1);
  }
  let best = room.playerSpawn,
    distance = Infinity;
  for (const x of xs)
    for (const y of ys) {
      const candidate = { x, y };
      const d = Math.hypot(x - ground.x, y - ground.y);
      if (d < distance && safe(candidate)) {
        best = candidate;
        distance = d;
      }
    }
  return best;
}
