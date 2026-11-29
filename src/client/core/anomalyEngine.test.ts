import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PILLOW_NOTE_SEQUENCE } from './anomalyDefinitions.ts';
import { AnomalyEngine, type AnomalyTickContext } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import {
  applyObjectAction,
  computeClockReading,
  DEFAULT_CLOCK_START_SECONDS,
  SessionObjectStateStore,
} from './objectState.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_NORMAL,
  SCENARIO_TIME_INFECTION,
} from './scenarios.ts';

function baseTick(overrides?: Partial<AnomalyTickContext>): AnomalyTickContext {
  return {
    dt: 0.1,
    playerGround: { x: 458, y: 416 },
    playerFacing: 's',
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

void describe('AnomalyEngine', async () => {
  await it('advances clock forward normally in baseline scenario and reverses continuously in A02', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(SCENARIO_NORMAL);

    for (let i = 0; i < 30; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    assert.ok(
      Math.abs(
        engine.getEffectiveClockSeconds() - (DEFAULT_CLOCK_START_SECONDS + 3)
      ) < 0.05
    );

    engine.loadScenario(createSingleAnomalyScenario('A02'));
    // First 2.5s tick forward, then continuously reverse without jumping
    for (let i = 0; i < 25; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    const atActivation = engine.getEffectiveClockSeconds();
    assert.ok(atActivation > DEFAULT_CLOCK_START_SECONDS);

    for (let i = 0; i < 20; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    const afterReversal = engine.getEffectiveClockSeconds();
    assert.ok(Math.abs(afterReversal - (atActivation - 2.0)) < 0.15);
  });

  await it('triggers A01 independent mirror reflection after observation dwell', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(createSingleAnomalyScenario('A01'));

    for (let i = 0; i < 22; i += 1) {
      const overrides = engine.update(
        baseTick({
          dt: 0.1,
          playerGround: { x: 576, y: 210 },
          playerFacing: 'n',
        })
      );
      if (i === 21) {
        assert.ok(overrides.reflectionOverride !== undefined);
        assert.ok(overrides.reflectionOverride.armWaveAngle !== undefined);
        assert.equal(engine.getInstance('A01')?.lifecycle, 'observable');
      }
    }
  });

  await it('unlocks hidden Channel Zero on A03 after 3 ordinary channel cycles', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    const store = new SessionObjectStateStore(BEDROOM_ROOM);
    engine.loadScenario(createSingleAnomalyScenario('A03'));

    const clock = computeClockReading(DEFAULT_CLOCK_START_SECONDS, 0);
    applyObjectAction(store, BEDROOM_ROOM, 'television', 'primary', clock);
    for (let i = 0; i < 3; i += 1) {
      const outcome = applyObjectAction(
        store,
        BEDROOM_ROOM,
        'television',
        'next_channel',
        clock
      );
      if (outcome !== null) {
        engine.notifyObjectAction(
          'television',
          'next_channel',
          outcome.nextState.isOn,
          outcome.nextState.isOpen,
          'player'
        );
      }
    }

    const overrides = engine.update(
      baseTick({
        tvIsOn: true,
        tvChannel: store.getState('television').channel,
      })
    );
    assert.equal(overrides.tvHiddenChannelUnlocked, true);

    const chNext1 = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      clock,
      { tvHiddenChannelUnlocked: true }
    );
    const chNext2 = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      clock,
      { tvHiddenChannelUnlocked: true }
    );
    const ch0 = applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      clock,
      { tvHiddenChannelUnlocked: true }
    );
    assert.equal(chNext1?.nextState.channel, 'abstract');
    assert.equal(chNext2?.nextState.channel, 'test-pattern');
    assert.equal(ch0?.nextState.channel, 'channel-zero');
  });

  await it('handles A04 wrong shadow, A05 nested wardrobe, A06 door, A07 window, A08 pillow notes, A09 desk & A10 chair', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);

    // A04 Lamp
    engine.loadScenario(createSingleAnomalyScenario('A04'));
    assert.equal(
      engine.update(baseTick({ lampIsOn: true })).lampWrongShadowActive,
      true
    );
    assert.equal(
      engine.update(baseTick({ lampIsOn: false })).lampWrongShadowActive,
      false
    );

    // A05 Wardrobe
    engine.loadScenario(createSingleAnomalyScenario('A05'));
    engine.notifyObjectAction('wardrobe', 'primary', false, true, 'player');
    assert.equal(
      engine.update(baseTick({ wardrobeIsOpen: true })).wardrobeNestedDepth,
      1
    );
    engine.notifyObjectAction('wardrobe', 'primary', false, false, 'player');
    engine.notifyObjectAction('wardrobe', 'primary', false, true, 'player');
    assert.equal(
      engine.update(baseTick({ wardrobeIsOpen: true })).wardrobeNestedDepth,
      2
    );

    // A06 Door & A07 Window
    engine.loadScenario(createSingleAnomalyScenario('A06'));
    engine.notifyObjectAction('door', 'primary', false, true, 'player');
    assert.equal(
      engine.update(baseTick({ doorIsOpen: true })).doorImpossibleView,
      true
    );

    engine.loadScenario(createSingleAnomalyScenario('A07'));
    assert.equal(engine.update(baseTick()).windowInverted, true);

    // A08 Pillow note cycling
    engine.loadScenario(createSingleAnomalyScenario('A08'));
    engine.notifyObjectAction('bed', 'primary', false, false, 'player');
    const n1 = engine.update(baseTick({ pillowLifted: true })).pillowNote;
    assert.equal(n1?.text, PILLOW_NOTE_SEQUENCE[0]);
    engine.notifyObjectAction('bed', 'primary', false, false, 'player');
    engine.notifyObjectAction('bed', 'primary', false, false, 'player');
    const n3 = engine.update(baseTick({ pillowLifted: true })).pillowNote;
    assert.equal(n3?.text, PILLOW_NOTE_SEQUENCE[2]);

    // A09 Desk look-away
    engine.loadScenario(createSingleAnomalyScenario('A09'));
    for (let i = 0; i < 22; i += 1) {
      engine.update(baseTick({ dt: 0.1, playerFacing: 's' }));
    }
    assert.equal(engine.update(baseTick({ dt: 0.05 })).deskArrangement, 1);

    // A10 Chair relocation
    engine.loadScenario(createSingleAnomalyScenario('A10'));
    for (let i = 0; i < 30; i += 1) {
      engine.update(
        baseTick({
          dt: 0.1,
          playerGround: { x: 740, y: 580 },
          playerFacing: 's',
        })
      );
    }
    const movedPos = engine.consumePendingChairRelocation();
    assert.ok(movedPos !== null);
  });

  await it('handles A12 Time Infection delayed revert without recursive event loops and resets cleanly', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(SCENARIO_TIME_INFECTION);

    // Advance past 2.0s activation
    for (let i = 0; i < 22; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }

    // Player switches lamp OFF -> schedules revert back ON in +3.0s
    engine.notifyObjectAction('lamp', 'primary', false, false, 'player');

    // Anomaly-originated notification must be ignored (no recursive revert!)
    engine.notifyObjectAction('lamp', 'primary', true, false, 'anomaly');

    for (let i = 0; i < 32; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }

    const reverts = engine.consumePendingReverts();
    assert.equal(reverts.length, 1);
    assert.equal(reverts[0]?.objectId, 'lamp');
    assert.equal(reverts[0]?.targetIsOn, true);
    assert.equal(engine.getInstance('A12')?.lifecycle, 'observable');

    // Full reset clears clock, pending reverts, and restores lifecycle
    engine.reset();
    assert.equal(
      engine.getEffectiveClockSeconds(),
      DEFAULT_CLOCK_START_SECONDS
    );
    assert.equal(engine.consumePendingReverts().length, 0);
    assert.equal(engine.getInstance('A12')?.lifecycle, 'configured');
  });

  await it('executes Phase 4.2 mirror, TV, and clock anomalies (A13–A22) cleanly and resets without leakage', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);

    // A13: Delayed reflection replays earlier movement after seeded delay
    engine.loadScenario(createSingleAnomalyScenario('A13'));
    for (let i = 0; i < 15; i += 1) {
      engine.update(
        baseTick({
          dt: 0.1,
          playerGround: { x: 525, y: 205 },
          playerFacing: 'e',
          playerIsMoving: true,
        })
      );
    }
    let a13Ov = engine.update(
      baseTick({
        dt: 0.1,
        playerGround: { x: 620, y: 205 },
        playerFacing: 'n',
        playerIsMoving: false,
      })
    );
    assert.ok(a13Ov.reflectionOverride !== undefined);
    assert.equal(a13Ov.reflectionOverride?.isMoving, true);
    assert.equal(engine.getInstance('A13')?.symptomVisible, true);

    // A14: Empty mirror hides reflection in observation zone
    engine.loadScenario(createSingleAnomalyScenario('A14'));
    for (let i = 0; i < 8; i += 1) {
      a13Ov = engine.update(
        baseTick({ dt: 0.1, playerGround: { x: 576, y: 210 } })
      );
    }
    assert.equal(a13Ov.reflectionOverride?.visible, false);
    assert.equal(engine.getInstance('A14')?.symptomVisible, true);

    // A15: Wrong appearance overrides silhouette/variant
    engine.loadScenario(createSingleAnomalyScenario('A15'));
    for (let i = 0; i < 7; i += 1) {
      a13Ov = engine.update(
        baseTick({ dt: 0.1, playerGround: { x: 576, y: 210 } })
      );
    }
    assert.ok(a13Ov.reflectionOverride?.appearanceVariant !== undefined);
    assert.equal(engine.getInstance('A15')?.symptomVisible, true);

    // A16: Someone behind you
    engine.loadScenario(createSingleAnomalyScenario('A16'));
    for (let i = 0; i < 9; i += 1) {
      a13Ov = engine.update(
        baseTick({ dt: 0.1, playerGround: { x: 576, y: 210 } })
      );
    }
    assert.equal(a13Ov.reflectionOverride?.extraFigureVisible, true);
    assert.equal(engine.getInstance('A16')?.symptomVisible, true);

    // A17: Frozen room captures initial snapshot & holds it while player moves
    engine.loadScenario(createSingleAnomalyScenario('A17'));
    engine.update(baseTick({ dt: 0.1, playerGround: { x: 458, y: 416 } }));
    const a17Ov = engine.update(
      baseTick({
        dt: 0.1,
        playerGround: { x: 640, y: 540 },
        tvIsOn: true,
      })
    );
    assert.equal(a17Ov.tvFeedOverride, 'frozen-room');
    assert.equal(a17Ov.tvFrozenSnapshot?.playerX, 458);
    assert.equal(engine.getInstance('A17')?.symptomVisible, true);

    // A18: Missing furniture
    engine.loadScenario({
      id: 'test-a18',
      label: 'A18',
      seed: 'a18',
      environmentId: 'bedroom-01',
      anomalies: [
        { anomalyId: 'A18', seededParams: { missingFurnitureId: 'wardrobe' } },
      ],
    });
    const a18Ov = engine.update(baseTick({ dt: 0.1, tvIsOn: true }));
    assert.equal(a18Ov.tvFeedOverride, 'missing-furniture');
    assert.equal(a18Ov.tvMissingFurnitureId, 'wardrobe');
    assert.equal(engine.getInstance('A18')?.symptomVisible, true);

    // A19: Still broadcasting after switching TV off
    engine.loadScenario(createSingleAnomalyScenario('A19'));
    engine.update(baseTick({ dt: 0.1, tvIsOn: true }));
    engine.notifyObjectAction(
      'television',
      'power_toggle',
      false,
      false,
      'player'
    );
    const a19Ov = engine.update(baseTick({ dt: 0.1, tvIsOn: false }));
    assert.equal(a19Ov.tvStillBroadcastingActive, true);
    assert.equal(engine.getInstance('A19')?.symptomVisible, true);

    // A20: Lost minutes jumps forward beyond normal elapsed seconds
    engine.loadScenario(createSingleAnomalyScenario('A20'));
    for (let i = 0; i < 110; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    assert.ok(
      engine.getEffectiveClockSeconds() >= DEFAULT_CLOCK_START_SECONDS + 540
    );
    assert.equal(engine.getInstance('A20')?.symptomVisible, true);

    // A21: Two times sets secondary offset
    engine.loadScenario(createSingleAnomalyScenario('A21'));
    for (let i = 0; i < 30; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    const a21Ov = engine.update(baseTick({ dt: 0.1 }));
    assert.ok(a21Ov.clockSecondaryOffsetSeconds !== undefined);
    assert.equal(engine.getInstance('A21')?.symptomVisible, true);

    // A22: Watched time freezes while watched, resumes when looking away
    engine.loadScenario(createSingleAnomalyScenario('A22'));
    const beforeWatch = engine.getEffectiveClockSeconds();
    for (let i = 0; i < 15; i += 1) {
      engine.update(
        baseTick({
          dt: 0.1,
          playerGround: { x: 498, y: 210 },
          playerFacing: 'n',
        })
      );
    }
    assert.equal(engine.getEffectiveClockSeconds(), beforeWatch);
    assert.equal(engine.getInstance('A22')?.symptomVisible, true);
    engine.update(baseTick({ dt: 0.1, playerFacing: 's' }));
    assert.ok(engine.getEffectiveClockSeconds() > beforeWatch);

    // Clean reset clears all A13-A22 overrides
    engine.loadScenario(createSingleAnomalyScenario('A07'));
    const resetOv = engine.update(baseTick({ dt: 0.1 }));
    assert.equal(resetOv.tvFeedOverride, undefined);
    assert.equal(resetOv.clockSecondaryOffsetSeconds, undefined);
    assert.equal(resetOv.reflectionOverride, undefined);
  });
});
