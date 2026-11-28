import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import type { RoomDefinition } from './roomTypes.ts';
import {
  resolveFootprintWorldRect,
  validateRoomDefinition,
} from './roomValidation.ts';

void describe('roomValidation', async () => {
  await it('validates BEDROOM_ROOM without errors and includes all required objects', () => {
    const result = validateRoomDefinition(BEDROOM_ROOM);
    assert.equal(result.valid, true, result.errors.join('; '));

    const ids = new Set(BEDROOM_ROOM.objects.map((o) => o.id));
    for (const requiredId of [
      'rug',
      'door',
      'window',
      'clock',
      'mirror',
      'desk',
      'chair',
      'bedside_table',
      'lamp',
      'bed',
      'wardrobe',
      'television',
    ]) {
      assert.equal(ids.has(requiredId), true, `Missing ${requiredId}`);
    }

    // Anomaly-ready objects must exist independently and carry compatibility metadata
    for (const anomalyId of [
      'mirror',
      'clock',
      'television',
      'lamp',
      'window',
      'door',
      'wardrobe',
    ]) {
      const obj = BEDROOM_ROOM.objects.find((o) => o.id === anomalyId);
      assert.ok(obj !== undefined);
      assert.equal(obj.anomaly?.compatible, true);
    }
  });

  await it('computes world footprints accurately relative to ground anchors', () => {
    const desk = BEDROOM_ROOM.objects.find((o) => o.id === 'desk');
    assert.ok(desk !== undefined);
    const rect = resolveFootprintWorldRect(desk);
    assert.deepEqual(rect, {
      x: 304,
      y: 194,
      width: 128,
      height: 44,
    });
  });

  await it('rejects overlapping footprints, out-of-bounds footprints, and duplicate IDs', () => {
    const firstObj = BEDROOM_ROOM.objects.find((o) => o.id === 'desk');
    assert.ok(firstObj !== undefined);

    const invalidRoom: RoomDefinition = {
      ...BEDROOM_ROOM,
      objects: [
        firstObj,
        {
          ...firstObj,
          id: 'desk', // duplicate id + overlapping footprint
        },
        {
          ...firstObj,
          id: 'out-of-bounds-prop',
          groundPosition: { x: 40, y: 200 },
        },
      ],
    };

    const result = validateRoomDefinition(invalidRoom);
    assert.equal(result.valid, false);
    assert.ok(
      result.errors.some((e) => e.includes('Duplicate room object id'))
    );
    assert.ok(
      result.errors.some((e) => e.includes('extends outside floorBounds'))
    );
  });
});
