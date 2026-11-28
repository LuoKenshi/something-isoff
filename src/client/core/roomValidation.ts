import type {
  PhysicalFootprint,
  Rect,
  RoomDefinition,
  RoomObjectDefinition,
} from './roomTypes.ts';

export type ValidationResult = {
  readonly valid: boolean;
  readonly errors: readonly string[];
};

/**
 * Converts an object's relative physical footprint into world-space AABB coordinates.
 */
export function resolveFootprintWorldRect(
  obj: RoomObjectDefinition
): Rect | null {
  if (obj.footprint === null) {
    return null;
  }
  return footprintToWorldRect(
    obj.groundPosition.x,
    obj.groundPosition.y,
    obj.footprint
  );
}

/**
 * Converts a relative footprint at a given ground anchor into a world-space rectangle.
 */
export function footprintToWorldRect(
  anchorX: number,
  anchorY: number,
  footprint: PhysicalFootprint
): Rect {
  return {
    x: anchorX + footprint.offsetX - footprint.width / 2,
    y: anchorY + footprint.offsetY - footprint.height / 2,
    width: footprint.width,
    height: footprint.height,
  };
}

/**
 * Checks whether two axis-aligned rectangles strictly overlap (touching edges do not count).
 */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/**
 * Checks whether `inner` is completely contained inside `outer`.
 */
export function rectContainsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/**
 * Validates a room definition for unique object IDs, valid dimensions,
 * spawn point containment, and footprint integrity.
 */
export function validateRoomDefinition(room: RoomDefinition): ValidationResult {
  const errors: string[] = [];
  const { dimensions, playerSpawn, objects } = room;

  if (dimensions.worldWidth <= 0 || dimensions.worldHeight <= 0) {
    errors.push('Room world dimensions must be positive.');
  }

  const floor = dimensions.floorBounds;
  if (floor.width <= 0 || floor.height <= 0) {
    errors.push('Room floorBounds must have positive width and height.');
  }

  if (
    playerSpawn.x < floor.x ||
    playerSpawn.x > floor.x + floor.width ||
    playerSpawn.y < floor.y ||
    playerSpawn.y > floor.y + floor.height
  ) {
    errors.push('Player spawn must be inside room floorBounds.');
  }

  const seenIds = new Set<string>();
  const solidFootprints: Array<{ readonly id: string; readonly rect: Rect }> =
    [];

  for (const obj of objects) {
    if (obj.id.trim().length === 0) {
      errors.push('Room object id must not be empty.');
    } else if (seenIds.has(obj.id)) {
      errors.push(`Duplicate room object id: ${obj.id}`);
    } else {
      seenIds.add(obj.id);
    }

    if (obj.visualSize.width <= 0 || obj.visualSize.height <= 0) {
      errors.push(`Object ${obj.id} must have positive visualSize.`);
    }

    if (obj.occlusion !== null) {
      if (obj.occlusion.fadedAlpha < 0 || obj.occlusion.fadedAlpha > 1) {
        errors.push(`Object ${obj.id} has invalid occlusion fadedAlpha.`);
      }
      if (obj.occlusion.zone.width <= 0 || obj.occlusion.zone.height <= 0) {
        errors.push(
          `Object ${obj.id} must have positive occlusion zone dimensions.`
        );
      }
    }

    if (obj.footprint !== null) {
      if (obj.footprint.width <= 0 || obj.footprint.height <= 0) {
        errors.push(
          `Object ${obj.id} footprint must have positive width and height.`
        );
      } else {
        const rect = resolveFootprintWorldRect(obj);
        if (rect !== null) {
          if (!rectContainsRect(floor, rect)) {
            errors.push(
              `Object ${obj.id} footprint extends outside floorBounds.`
            );
          }
          for (const existing of solidFootprints) {
            if (rectsOverlap(existing.rect, rect)) {
              errors.push(
                `Object ${obj.id} footprint overlaps with ${existing.id}.`
              );
            }
          }
          solidFootprints.push({ id: obj.id, rect });
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
