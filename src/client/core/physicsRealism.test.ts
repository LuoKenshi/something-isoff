import assert from 'node:assert/strict';
import { it } from 'node:test';
import { DEFAULT_ANOMALY_REGISTRY } from './anomalyDefinitions.ts';
import { AnomalyEngine, type AnomalyTickContext } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { buildMirrorRoomSurfaces, clipToMirror } from './mirrorRoom.ts';
import { SessionObjectStateStore } from './objectState.ts';
import {
  BEDROOM_MIRROR_CONFIG,
  computeMirrorReflectionState,
} from './reflection.ts';
import {
  BED_EXTENSION_LENGTH,
  findSafeGroundPosition,
  resolvePhysicalRoom,
} from './roomPhysics.ts';
import { rectsOverlap, resolveFootprintWorldRect } from './roomValidation.ts';
import { createSingleAnomalyScenario, SCENARIO_NORMAL } from './scenarios.ts';
import {
  buildBlockingObstacles,
  evaluateNearbyInteractions,
} from './interaction.ts';

function tick(overrides: Partial<AnomalyTickContext> = {}): AnomalyTickContext {
  return {
    dt: 0.1,
    playerGround: { x: 576, y: 210 },
    playerFacing: 'n',
    playerIsMoving: false,
    activeInspectionObjectId: null,
    lampIsOn: true,
    wardrobeIsOpen: false,
    doorIsOpen: false,
    pillowLifted: false,
    tvIsOn: false,
    tvChannel: 'weather',
    ...overrides,
  };
}

void it('normal mirror depth no longer depends on evidence zones, and normal reset removes every mirror anomaly', () => {
  for (const id of ['A01', 'A13', 'A14', 'A15', 'A16']) {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(createSingleAnomalyScenario(id));
    for (let i = 0; i < 40; i++)
      engine.update(
        tick({
          playerGround: { x: 515, y: 194 },
          activeInspectionObjectId: 'mirror',
        })
      );
    engine.notifyObjectInspected('mirror');
    assert.notEqual(
      engine.getInstance(id)?.lifecycle,
      'observable',
      `${id}: off-aperture inspection cannot prove a reflection anomaly`
    );
    for (let i = 0; i < 40; i++)
      engine.update(tick({ playerGround: { x: 576, y: 500 } }));
    assert.notEqual(
      engine.getInstance(id)?.lifecycle,
      'observable',
      `${id}: distant reflection must not award close observation`
    );
    let overrides = engine.update(tick());
    for (let i = 0; i < 40; i++) overrides = engine.update(tick());
    const state = computeMirrorReflectionState(
      { x: 576, y: 210 },
      'n',
      false,
      BEDROOM_MIRROR_CONFIG,
      overrides.reflectionOverride
    );
    if (id === 'A01') assert.notEqual(state.armWaveAngle, undefined);
    if (id === 'A13')
      assert.equal(overrides.reflectionOverride?.isMoving, false);
    if (id === 'A14') assert.equal(state.visible, false);
    if (id === 'A15') assert.notEqual(state.appearanceVariant, undefined);
    if (id === 'A16') assert.equal(state.extraFigureVisible, true);
    engine.loadScenario(SCENARIO_NORMAL);
    assert.equal(engine.update(tick()).reflectionOverride, undefined);
    assert.equal(
      computeMirrorReflectionState(
        { x: 576, y: 500 },
        'n',
        false,
        BEDROOM_MIRROR_CONFIG
      ).visible,
      true
    );
  }
});

void it('every authored anomaly produces finite clipped mirror geometry and a safe physical room without mutating the baseline', () => {
  const original = JSON.stringify(BEDROOM_ROOM);
  const store = new SessionObjectStateStore(BEDROOM_ROOM);
  for (const def of DEFAULT_ANOMALY_REGISTRY.getAll()) {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(createSingleAnomalyScenario(def.id));
    let overrides = engine.update(tick());
    for (let i = 0; i < 65; i++) overrides = engine.update(tick());
    const surfaces = buildMirrorRoomSurfaces(
      BEDROOM_ROOM,
      BEDROOM_MIRROR_CONFIG,
      (id) => store.getState(id),
      overrides
    );
    assert.ok(surfaces.length > 0, def.id);
    for (const surface of surfaces)
      for (const point of surface.points) {
        assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), def.id);
        const glass = BEDROOM_MIRROR_CONFIG.glassRect;
        assert.ok(
          point.x >= glass.x - 1e-8 && point.x <= glass.x + glass.width + 1e-8,
          def.id
        );
        assert.ok(
          point.y >= glass.y - 1e-8 && point.y <= glass.y + glass.height + 1e-8,
          def.id
        );
      }
    const room = resolvePhysicalRoom(BEDROOM_ROOM, overrides);
    const point = findSafeGroundPosition(
      { x: 766, y: 380 },
      { width: 26, height: 14 },
      room
    );
    const body = { x: point.x - 13, y: point.y - 14, width: 26, height: 14 };
    for (const obj of room.objects) {
      const rect = resolveFootprintWorldRect(obj);
      if (rect)
        assert.equal(rectsOverlap(body, rect), false, `${def.id}/${obj.id}`);
    }
  }
  assert.equal(JSON.stringify(BEDROOM_ROOM), original);
});

void it('vanishing/moving chairs and extended beds update collisions, reach and reset together', () => {
  const engine = new AnomalyEngine(BEDROOM_ROOM);
  const base = engine.update(tick());
  const hidden = resolvePhysicalRoom(BEDROOM_ROOM, {
    ...base,
    chairEmptyHidden: true,
  });
  assert.equal(hidden.objects.find((o) => o.id === 'chair')?.footprint, null);
  const moved = resolvePhysicalRoom(BEDROOM_ROOM, {
    ...base,
    chairPosition: { x: 480, y: 430 },
  });
  assert.deepEqual(
    moved.objects.find((o) => o.id === 'chair')?.groundPosition,
    { x: 480, y: 430 }
  );
  const expanded = resolvePhysicalRoom(BEDROOM_ROOM, {
    ...base,
    bedImpossibleExtended: true,
  });
  const bed = expanded.objects.find((o) => o.id === 'bed');
  assert.ok(bed);
  const rect = resolveFootprintWorldRect(bed);
  assert.ok(rect);
  assert.equal(rect.y + rect.height, 362 + BED_EXTENSION_LENGTH);
  const nearby = evaluateNearbyInteractions(
    expanded,
    { x: 766, y: 420 },
    'n',
    null,
    buildBlockingObstacles(expanded)
  );
  assert.ok(
    nearby.inRangeIds.includes('bed'),
    'extended footboard remains interactable'
  );
  const restored = resolvePhysicalRoom(BEDROOM_ROOM);
  assert.deepEqual(restored, BEDROOM_ROOM);
  for (const y of [360, 370, 380, 396]) {
    const safe = findSafeGroundPosition(
      { x: 766, y },
      { width: 26, height: 14 },
      expanded
    );
    assert.equal(
      rectsOverlap(
        { x: safe.x - 13, y: safe.y - 14, width: 26, height: 14 },
        rect
      ),
      false
    );
    assert.ok(
      Math.hypot(safe.x - 766, safe.y - y) < 65,
      'resolve locally, do not send player to spawn'
    );
  }
});

void it('mirror aperture clips crossing geometry instead of pinning it at the edge', () => {
  const glass = { x: 0, y: 0, width: 10, height: 10 };
  const clipped = clipToMirror(
    [
      { x: -5, y: 2 },
      { x: 5, y: 2 },
      { x: 5, y: 8 },
      { x: -5, y: 8 },
    ],
    glass
  );
  assert.equal(Math.min(...clipped.map((p) => p.x)), 0);
  assert.equal(Math.max(...clipped.map((p) => p.x)), 5);
  assert.equal(
    clipToMirror(
      [
        { x: 11, y: 1 },
        { x: 12, y: 1 },
        { x: 12, y: 2 },
      ],
      glass
    ).length,
    0
  );
});
