import type { FacingDirection } from './movement.ts';
import { computeRenderDepth } from './depthSorting.ts';
import type {
  Point2D,
  Rect,
  RoomDefinition,
  RoomObjectDefinition,
} from './roomTypes.ts';
import { resolveFootprintWorldRect } from './roomValidation.ts';

export type InteractionCandidate = {
  readonly object: RoomObjectDefinition;
  readonly interactionPoint: Point2D;
  readonly distance: number;
  readonly score: number;
};

export type InteractionEvaluation = {
  readonly inRangeIds: readonly string[];
  readonly selected: InteractionCandidate | null;
};

type BlockingObstacle = {
  readonly objectId: string;
  readonly rect: Rect;
};

const STABILITY_BIAS = 0.14;
const FACING_WEIGHT = 0.28;

/**
 * Converts a compass FacingDirection into a normalized 2D unit vector.
 */
export function facingDirectionToVector(facing: FacingDirection): Point2D {
  switch (facing) {
    case 'n':
      return { x: 0, y: -1 };
    case 'ne':
      return { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
    case 'e':
      return { x: 1, y: 0 };
    case 'se':
      return { x: Math.SQRT1_2, y: Math.SQRT1_2 };
    case 's':
      return { x: 0, y: 1 };
    case 'sw':
      return { x: -Math.SQRT1_2, y: Math.SQRT1_2 };
    case 'w':
      return { x: -1, y: 0 };
    case 'nw':
      return { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
  }
}

/**
 * Checks whether line segment AB intersects axis-aligned rectangle `rect`
 * using slab clipping.
 */
export function segmentIntersectsRect(
  a: Point2D,
  b: Point2D,
  rect: Rect
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let tMin = 0;
  let tMax = 1;

  const checkAxis = (
    p0: number,
    delta: number,
    minBound: number,
    maxBound: number
  ): boolean => {
    if (Math.abs(delta) < 1e-8) {
      return p0 >= minBound && p0 <= maxBound;
    }
    let t1 = (minBound - p0) / delta;
    let t2 = (maxBound - p0) / delta;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    return tMin <= tMax;
  };

  if (!checkAxis(a.x, dx, rect.x, rect.x + rect.width)) return false;
  if (!checkAxis(a.y, dy, rect.y, rect.y + rect.height)) return false;
  return true;
}

/**
 * Collects solid obstacles that block line of sight for interactions.
 */
export function buildBlockingObstacles(
  room: RoomDefinition
): readonly BlockingObstacle[] {
  const result: BlockingObstacle[] = [];
  for (const obj of room.objects) {
    if (obj.footprint === null) continue;
    if (obj.footprint.blocksLineOfSight === false) continue;
    const rect = resolveFootprintWorldRect(obj);
    if (rect !== null) {
      result.push({ objectId: obj.id, rect });
    }
  }
  return result;
}

/**
 * Shrinks a rectangle slightly so interaction points positioned on an object's
 * front edge do not self-block when approached from the accessible side.
 */
function shrinkRect(rect: Rect, inset: number): Rect {
  const w = Math.max(rect.width - inset * 2, 2);
  const h = Math.max(rect.height - inset * 2, 2);
  return {
    x: rect.x + (rect.width - w) / 2,
    y: rect.y + (rect.height - h) / 2,
    width: w,
    height: h,
  };
}

/**
 * Checks if an interaction point is reachable from `playerGround` without
 * crossing a solid obstacle (or crossing through the back of the target itself).
 */
export function hasLineOfSightToPoint(
  playerGround: Point2D,
  targetPoint: Point2D,
  targetObjectId: string,
  obstacles: readonly BlockingObstacle[]
): boolean {
  for (const obs of obstacles) {
    const testRect =
      obs.objectId === targetObjectId ? shrinkRect(obs.rect, 4) : obs.rect;
    if (segmentIntersectsRect(playerGround, targetPoint, testRect)) {
      return false;
    }
  }
  return true;
}

/**
 * Computes the visual bounding rectangle of an object in world space,
 * used for pointer/tap hit-testing.
 */
export function getObjectVisualRect(obj: RoomObjectDefinition): Rect {
  const elevation = obj.visualSize.elevation ?? 0;
  return {
    x: obj.groundPosition.x - obj.visualSize.width / 2,
    y: obj.groundPosition.y - elevation - obj.visualSize.height,
    width: obj.visualSize.width,
    height: obj.visualSize.height,
  };
}

/**
 * Evaluates all interactable objects in the room and selects the best stable
 * target considering proximity, facing direction, obstacle blocking, and hysteresis.
 */
export function evaluateNearbyInteractions(
  room: RoomDefinition,
  playerGround: Point2D,
  playerFacing: FacingDirection,
  currentTargetId: string | null,
  obstacles: readonly BlockingObstacle[] = buildBlockingObstacles(room)
): InteractionEvaluation {
  const facingVec = facingDirectionToVector(playerFacing);
  const inRangeIds: string[] = [];
  let bestCandidate: InteractionCandidate | null = null;

  for (const obj of room.objects) {
    const meta = obj.interaction;
    if (meta === undefined || !meta.interactable) continue;

    const points =
      meta.interactionPoints !== undefined && meta.interactionPoints.length > 0
        ? meta.interactionPoints
        : [obj.groundPosition];

    let nearestReachable: {
      readonly point: Point2D;
      readonly dist: number;
    } | null = null;

    for (const pt of points) {
      const dist = Math.hypot(pt.x - playerGround.x, pt.y - playerGround.y);
      if (dist > meta.inspectRange) continue;
      if (!hasLineOfSightToPoint(playerGround, pt, obj.id, obstacles)) continue;

      if (nearestReachable === null || dist < nearestReachable.dist) {
        nearestReachable = { point: pt, dist };
      }
    }

    if (nearestReachable === null) continue;

    inRangeIds.push(obj.id);

    const { point, dist } = nearestReachable;
    const normDist = meta.inspectRange > 0 ? dist / meta.inspectRange : 0;

    let facingAlignment: number;
    if (dist > 1) {
      const toObjX = (point.x - playerGround.x) / dist;
      const toObjY = (point.y - playerGround.y) / dist;
      facingAlignment = toObjX * facingVec.x + toObjY * facingVec.y;
    } else {
      facingAlignment = 1;
    }

    const stabilityBonus = obj.id === currentTargetId ? STABILITY_BIAS : 0;
    const score = normDist - facingAlignment * FACING_WEIGHT - stabilityBonus;

    if (bestCandidate === null || score < bestCandidate.score) {
      bestCandidate = {
        object: obj,
        interactionPoint: point,
        distance: dist,
        score,
      };
    }
  }

  return {
    inRangeIds,
    selected: bestCandidate,
  };
}

/**
 * Checks whether a world-space click/tap falls on an interactable object that is
 * currently within range and line of sight.
 */
export function findClickableObjectInRange(
  room: RoomDefinition,
  worldPoint: Point2D,
  playerGround: Point2D,
  obstacles: readonly BlockingObstacle[] = buildBlockingObstacles(room)
): RoomObjectDefinition | null {
  // Match the renderer's actual layer and depth offsets, including elevated props.
  const candidates = room.objects
    .filter((obj) => obj.interaction?.interactable === true)
    .slice()
    .sort(
      (a, b) =>
        computeRenderDepth(b.layer, b.groundPosition.y, b.depthOffset) -
        computeRenderDepth(a.layer, a.groundPosition.y, a.depthOffset)
    );

  for (const obj of candidates) {
    const visualRect = getObjectVisualRect(obj);
    const pad = 6;
    const hit =
      worldPoint.x >= visualRect.x - pad &&
      worldPoint.x <= visualRect.x + visualRect.width + pad &&
      worldPoint.y >= visualRect.y - pad &&
      worldPoint.y <= visualRect.y + visualRect.height + pad;

    if (!hit) continue;

    const meta = obj.interaction;
    if (meta === undefined) continue;

    const points =
      meta.interactionPoints !== undefined && meta.interactionPoints.length > 0
        ? meta.interactionPoints
        : [obj.groundPosition];

    for (const pt of points) {
      const dist = Math.hypot(pt.x - playerGround.x, pt.y - playerGround.y);
      if (
        dist <= meta.inspectRange &&
        hasLineOfSightToPoint(playerGround, pt, obj.id, obstacles)
      ) {
        return obj;
      }
    }
  }

  return null;
}
