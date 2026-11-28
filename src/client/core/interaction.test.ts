import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import {
  buildBlockingObstacles,
  evaluateNearbyInteractions,
  findClickableObjectInRange,
} from './interaction.ts';

void describe('interaction', async () => {
  const obstacles = buildBlockingObstacles(BEDROOM_ROOM);

  await it('detects reachable objects inside range and clears when leaving range', () => {
    const nearLamp = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 648, y: 270 },
      'n',
      null,
      obstacles
    );
    assert.ok(nearLamp.inRangeIds.includes('lamp'));
    assert.equal(nearLamp.selected?.object.id, 'lamp');

    const centerRoom = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 458, y: 416 },
      's',
      'lamp',
      obstacles
    );
    assert.equal(centerRoom.inRangeIds.length, 0);
    assert.equal(centerRoom.selected, null);
  });

  await it('prevents interactions through solid obstacles and from behind wardrobe/tv', () => {
    // Standing south of wardrobe cannot interact with door through wardrobe
    const southOfWardrobe = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 164, y: 405 },
      'n',
      null,
      obstacles
    );
    assert.equal(southOfWardrobe.inRangeIds.includes('door'), false);
    assert.equal(southOfWardrobe.selected?.object.id, 'wardrobe');

    // Standing behind wardrobe cannot open its front doors through the cabinet
    const behindWardrobe = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 164, y: 315 },
      's',
      null,
      obstacles
    );
    assert.equal(behindWardrobe.inRangeIds.includes('wardrobe'), false);

    // Standing behind TV stand cannot operate TV through the cabinet
    const behindTv = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 642, y: 492 },
      's',
      null,
      obstacles
    );
    assert.equal(behindTv.inRangeIds.includes('television'), false);
  });

  await it('allows window interaction over the low desk and prefers facing/closer target', () => {
    // Beside the desk near back wall -> window is reachable
    const besideDesk = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 295, y: 205 },
      'ne',
      null,
      obstacles
    );
    assert.ok(besideDesk.inRangeIds.includes('window'));

    // Directly in front of desk -> desk is closer and selected
    const atDesk = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 356, y: 256 },
      'n',
      null,
      obstacles
    );
    assert.equal(atDesk.selected?.object.id, 'desk');
  });

  await it('applies selection stability bias to avoid flickering between adjacent targets', () => {
    // Midpoint between clock (498, 194) and mirror (576, 194) is x = 537
    const keepingClock = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 540, y: 214 },
      'n',
      'clock',
      obstacles
    );
    assert.equal(keepingClock.selected?.object.id, 'clock');

    const keepingMirror = evaluateNearbyInteractions(
      BEDROOM_ROOM,
      { x: 534, y: 214 },
      'n',
      'mirror',
      obstacles
    );
    assert.equal(keepingMirror.selected?.object.id, 'mirror');
  });

  await it('supports click/tap object lookup only within permitted range and line of sight', () => {
    // Mirror visual center is roughly (576, 119)
    const hitInRange = findClickableObjectInRange(
      BEDROOM_ROOM,
      { x: 576, y: 120 },
      { x: 576, y: 215 },
      obstacles
    );
    assert.equal(hitInRange?.id, 'mirror');

    const hitOutOfRange = findClickableObjectInRange(
      BEDROOM_ROOM,
      { x: 576, y: 120 },
      { x: 458, y: 450 },
      obstacles
    );
    assert.equal(hitOutOfRange, null);
  });
});
