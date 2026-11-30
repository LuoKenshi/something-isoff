import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import {
  applyObjectAction,
  computeClockReading,
  DEFAULT_CLOCK_START_SECONDS,
  SessionObjectStateStore,
} from './objectState.ts';

void describe('objectState', async () => {
  const startClock = computeClockReading(DEFAULT_CLOCK_START_SECONDS, 0);

  await it('advances the deterministic investigation clock cleanly', () => {
    const t0 = computeClockReading(DEFAULT_CLOCK_START_SECONDS, 0);
    assert.equal(t0.formatted, '10:10:00');

    const t1 = computeClockReading(DEFAULT_CLOCK_START_SECONDS, 65);
    assert.equal(t1.hours24, 10);
    assert.equal(t1.minutes, 11);
    assert.equal(t1.seconds, 5);
    assert.equal(t1.formatted, '10:11:05');
  });

  await it('toggles lamp, wardrobe, door, window blinds, bed pillow, and desk items', () => {
    const store = new SessionObjectStateStore(BEDROOM_ROOM);

    const lampOff = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'lamp',
      'primary',
      startClock
    );
    assert.equal(lampOff?.nextState.isOn, false);
    assert.equal(lampOff?.stateChanged, true);

    const wardrobeOpen = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'wardrobe',
      'primary',
      startClock
    );
    assert.equal(wardrobeOpen?.nextState.isOpen, true);

    const doorOpen = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'door',
      'primary',
      startClock
    );
    assert.equal(doorOpen?.nextState.isOpen, true);

    const blindsClosed = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'window',
      'toggle_curtains',
      startClock
    );
    assert.equal(blindsClosed?.nextState.curtainsOpen, false);

    const pillowLifted = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'bed',
      'primary',
      startClock
    );
    assert.equal(pillowLifted?.nextState.pillowLifted, true);

    const deskMug = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'desk',
      'inspect_mug',
      startClock
    );
    assert.equal(deskMug?.nextState.deskFocus, 'mug');

    // Immutable room definition must remain unchanged
    const lampDef = BEDROOM_ROOM.objects.find((o) => o.id === 'lamp');
    assert.equal(lampDef?.baseState.isOn, true);
  });

  await it('handles television power and 4-channel cycling while rejecting channel change when off', () => {
    const store = new SessionObjectStateStore(BEDROOM_ROOM);

    // Channel change blocked while powered off
    const blocked = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      startClock
    );
    assert.equal(blocked, null);

    // Primary interaction powers on and opens inspection
    const powerOn = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'primary',
      startClock
    );
    assert.equal(powerOn?.nextState.isOn, true);
    assert.equal(powerOn?.opensInspection, true);
    assert.equal(powerOn?.nextState.channel, 'weather');

    const ch2 = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      startClock
    );
    assert.equal(ch2?.nextState.channel, 'abstract');

    const ch3 = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      startClock
    );
    assert.equal(ch3?.nextState.channel, 'test-pattern');

    const roomChannel = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      startClock
    );
    assert.equal(roomChannel?.nextState.channel, 'room');
    const wrapCh1 = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      startClock
    );
    assert.equal(wrapCh1?.nextState.channel, 'weather');

    const powerOff = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'power_toggle',
      startClock
    );
    assert.equal(powerOff?.nextState.isOn, false);
  });

  await it('restores all runtime states on session reset', () => {
    const store = new SessionObjectStateStore(BEDROOM_ROOM);
    applyObjectAction(store, BEDROOM_ROOM, 'lamp', 'primary', startClock);
    applyObjectAction(store, BEDROOM_ROOM, 'wardrobe', 'primary', startClock);
    applyObjectAction(store, BEDROOM_ROOM, 'bed', 'primary', startClock);

    store.reset();

    assert.equal(store.getState('lamp').isOn, true);
    assert.equal(store.getState('wardrobe').isOpen, false);
    assert.equal(store.getState('bed').pillowLifted, false);
    assert.equal(store.getState('television').isOn, false);
  });
});
