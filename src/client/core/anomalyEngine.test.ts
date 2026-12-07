import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PILLOW_NOTE_SEQUENCE } from './anomalyDefinitions.ts';
import { AnomalyEngine, type AnomalyTickContext } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { canObserveMirror } from './reflection.ts';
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

    // The fourth normal channel is the always-available room camera.
    assert.equal(store.getState('television').channel, 'room');
    applyObjectAction(
      store,
      BEDROOM_ROOM,
      'television',
      'next_channel',
      clock,
      { tvHiddenChannelUnlocked: true }
    );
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
    assert.equal(canObserveMirror({ x: 550, y: 205 }, false), true);
    assert.equal(canObserveMirror({ x: 600, y: 205 }, false), true);
    engine.loadScenario(createSingleAnomalyScenario('A13'));
    for (let i = 0; i < 15; i += 1) {
      engine.update(
        baseTick({
          dt: 0.1,
          playerGround: { x: 550, y: 205 },
          playerFacing: 'e',
          playerIsMoving: true,
        })
      );
    }
    let a13Ov = engine.update(
      baseTick({
        dt: 0.1,
        playerGround: { x: 600, y: 205 },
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
        tvChannel: 'room',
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
    const a18Ov = engine.update(
      baseTick({ dt: 0.1, tvIsOn: true, tvChannel: 'room' })
    );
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

  await it('executes Batch 4 lamp, wardrobe, door & window anomalies (A23–A34) and resets cleanly', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);

    // A23: Light Without Power
    engine.loadScenario(createSingleAnomalyScenario('A23'));
    engine.notifyObjectAction('lamp', 'primary', false, false);
    const a23Ov = engine.update(baseTick({ dt: 0.2, lampIsOn: false }));
    assert.equal(a23Ov.lampUnpoweredGlow, true);
    assert.equal(engine.getInstance('A23')?.symptomVisible, true);

    // Inspecting an unlit lamp cannot establish a visible light pool.
    for (const id of ['A24', 'A25']) {
      engine.loadScenario(createSingleAnomalyScenario(id));
      engine.update(baseTick({ lampIsOn: false }));
      engine.notifyObjectInspected('lamp');
      assert.equal(engine.getInstance(id)?.symptomVisible, false, id);
    }

    // A24: Unnatural Light (opposite side pool)
    engine.loadScenario(createSingleAnomalyScenario('A24'));
    for (let i = 0; i < 15; i += 1) {
      engine.update(baseTick({ dt: 0.1, lampIsOn: true }));
    }
    const a24Ov = engine.update(baseTick({ dt: 0.1, lampIsOn: true }));
    assert.equal(a24Ov.lampLightPoolOpposite, true);
    assert.ok(
      a24Ov.lampLightPoolPosition !== undefined &&
        a24Ov.lampLightPoolPosition !== null
    );
    assert.ok(a24Ov.lampLightPoolPosition.x < 350);
    assert.equal(engine.getInstance('A24')?.symptomVisible, true);

    // A25 needs relative movement while the light is visible.
    engine.loadScenario(createSingleAnomalyScenario('A25'));
    engine.notifyObjectAction('lamp', 'primary', true, false);
    for (let i = 0; i < 25; i++) {
      engine.update(
        baseTick({ lampIsOn: true, playerGround: { x: 250, y: 340 } })
      );
    }
    assert.equal(engine.getInstance('A25')?.symptomVisible, false);
    engine.update(
      baseTick({ dt: 0.1, lampIsOn: true, playerGround: { x: 250, y: 340 } })
    );
    const a25Ov = engine.update(
      baseTick({ dt: 0.1, lampIsOn: true, playerGround: { x: 420, y: 360 } })
    );
    assert.equal(a25Ov.lampLightPoolFollowing, true);
    assert.equal(a25Ov.lampLightPoolPosition?.x, 420);
    assert.equal(engine.getInstance('A25')?.symptomVisible, true);

    // A26: Flooded Interior
    engine.loadScenario(createSingleAnomalyScenario('A26'));
    engine.notifyObjectAction('wardrobe', 'primary', false, true);
    const a26Ov = engine.update(baseTick({ dt: 0.1, wardrobeIsOpen: true }));
    assert.equal(a26Ov.wardrobeInteriorMode, 'flooded');
    assert.equal(engine.getInstance('A26')?.symptomVisible, true);

    // A27: Changing Contents swaps variants across opens
    engine.loadScenario(createSingleAnomalyScenario('A27'));
    engine.notifyObjectAction('wardrobe', 'primary', false, true);
    const v1 = engine.update(
      baseTick({ dt: 0.1, wardrobeIsOpen: true })
    ).wardrobeContentVariant;
    engine.notifyObjectAction('wardrobe', 'primary', false, false);
    engine.notifyObjectAction('wardrobe', 'primary', false, true);
    const v2 = engine.update(
      baseTick({ dt: 0.1, wardrobeIsOpen: true })
    ).wardrobeContentVariant;
    assert.notEqual(v1, v2);
    assert.equal(engine.getInstance('A27')?.symptomVisible, true);

    // A28: Floating Clothes
    engine.loadScenario(createSingleAnomalyScenario('A28'));
    engine.notifyObjectAction('wardrobe', 'primary', false, true);
    const a28Ov = engine.update(baseTick({ dt: 0.1, wardrobeIsOpen: true }));
    assert.equal(a28Ov.wardrobeInteriorMode, 'floating-clothes');
    assert.equal(engine.getInstance('A28')?.symptomVisible, true);

    // A29, A30, A31: Door modes
    for (const [id, expectedMode] of [
      ['A29', 'other-world'],
      ['A30', 'bedroom-altered'],
      ['A31', 'brick-wall'],
    ] as const) {
      engine.loadScenario(createSingleAnomalyScenario(id));
      engine.notifyObjectAction('door', 'primary', false, true);
      const ov = engine.update(baseTick({ dt: 0.1, doorIsOpen: true }));
      assert.equal(ov.doorInteriorMode, expectedMode);
      assert.equal(engine.getInstance(id)?.symptomVisible, true);
    }

    // A32, A33: Window modes
    for (const [id, expectedWin] of [
      ['A32', 'impossible-weather'],
      ['A33', 'inside-outside'],
    ] as const) {
      engine.loadScenario(createSingleAnomalyScenario(id));
      const ov = engine.update(
        baseTick({
          dt: 0.1,
          playerGround: { x: 368, y: 205 },
          windowCurtainsOpen: true,
        })
      );
      assert.equal(ov.windowMode, expectedWin);
      assert.equal(engine.getInstance(id)?.symptomVisible, true);
    }

    // A34: Following Moon shifts moonNormX with player X
    engine.loadScenario(createSingleAnomalyScenario('A34'));
    const moonLeft = engine.update(
      baseTick({
        dt: 0.1,
        playerGround: { x: 260, y: 205 },
        windowCurtainsOpen: true,
      })
    );
    const moonRight = engine.update(
      baseTick({
        dt: 0.1,
        playerGround: { x: 460, y: 205 },
        windowCurtainsOpen: true,
      })
    );
    assert.equal(moonRight.windowMode, 'following-moon');
    assert.ok(
      (moonRight.windowMoonNormX ?? 0) > (moonLeft.windowMoonNormX ?? 1)
    );
    assert.equal(engine.getInstance('A34')?.symptomVisible, true);

    // Clean reset clears all A23-A34 overrides
    engine.loadScenario(createSingleAnomalyScenario('A01'));
    const cleared = engine.update(baseTick({ dt: 0.1 }));
    assert.equal(cleared.lampUnpoweredGlow, undefined);
    assert.equal(cleared.wardrobeInteriorMode, undefined);
    assert.equal(cleared.doorInteriorMode, undefined);
    assert.equal(cleared.windowMode, undefined);
  });

  await it('executes Batch 5 bed, desk, chair & notebook anomalies (A35–A48) and resets cleanly', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);

    // A35: Returning Pillow emits targetPillowLifted revert
    engine.loadScenario(createSingleAnomalyScenario('A35'));
    engine.notifyObjectAction('bed', 'primary', false, false);
    for (let i = 0; i < 20; i += 1) {
      engine.update(baseTick({ dt: 0.1, pillowLifted: true }));
    }
    const reverts = engine.consumePendingReverts();
    assert.equal(
      reverts.some(
        (r) => r.objectId === 'bed' && r.targetPillowLifted === false
      ),
      true
    );
    assert.equal(engine.getInstance('A35')?.symptomVisible, true);

    // A36, A37, A38: Bed visual anomalies
    engine.loadScenario(createSingleAnomalyScenario('A36'));
    const a36Ov = engine.update(
      baseTick({ dt: 0.2, playerGround: { x: 700, y: 310 } })
    );
    assert.equal(a36Ov.bedUnderneathBumpActive, true);
    assert.equal(engine.getInstance('A36')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A37'));
    const a37Ov = engine.update(
      baseTick({ dt: 0.2, playerGround: { x: 700, y: 310 } })
    );
    assert.equal(a37Ov.bedPillowFloating, true);
    assert.equal(engine.getInstance('A37')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A38'));
    const a38Ov = engine.update(
      baseTick({ dt: 0.2, playerGround: { x: 700, y: 310 } })
    );
    assert.equal(a38Ov.bedImpossibleExtended, true);
    assert.equal(engine.getInstance('A38')?.symptomVisible, true);

    // A39, A40, A41, A42: Desk & mug anomalies
    engine.loadScenario(createSingleAnomalyScenario('A39'));
    engine.notifyObjectAction('desk', 'turn_page', false, false);
    engine.notifyObjectAction('desk', 'turn_page', false, false);
    const a39Ov = engine.update(baseTick({ dt: 0.1 }));
    assert.equal(a39Ov.deskEndlessPageActive, true);
    assert.equal(engine.getInstance('A39')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A40'));
    engine.notifyObjectAction('desk', 'inspect_notebook', false, false);
    for (let i = 0; i < 25; i += 1) {
      engine.update(
        baseTick({
          dt: 0.1,
          activeInspectionObjectId: 'desk',
          deskNotebookOpen: true,
        })
      );
    }
    const a40Ov = engine.update(
      baseTick({
        dt: 0.1,
        activeInspectionObjectId: 'desk',
        deskNotebookOpen: true,
      })
    );
    assert.ok(
      a40Ov.deskRewritingText !== undefined &&
        a40Ov.deskRewritingText.length > 0
    );
    assert.equal(engine.getInstance('A40')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A41'));
    const a41Ov = engine.update(
      baseTick({ dt: 0.1, activeInspectionObjectId: 'desk' })
    );
    assert.equal(a41Ov.deskMugTilted, true);
    assert.equal(engine.getInstance('A41')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A42'));
    for (let i = 0; i < 70; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    const a42Ov = engine.update(baseTick({ dt: 0.1 }));
    assert.ok((a42Ov.deskMugCount ?? 1) >= 2 && (a42Ov.deskMugCount ?? 1) <= 4);
    assert.equal(engine.getInstance('A42')?.symptomVisible, true);

    // A43, A44, A45: Chair anomalies
    engine.loadScenario(createSingleAnomalyScenario('A43'));
    for (let i = 0; i < 15; i += 1) {
      engine.update(baseTick({ dt: 0.1, playerGround: { x: 520, y: 278 } }));
    }
    const a43Ov = engine.update(
      baseTick({ dt: 0.1, playerGround: { x: 520, y: 278 } })
    );
    assert.equal(a43Ov.chairFacingDir, 'e');
    assert.equal(engine.getInstance('A43')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A44'));
    for (let i = 0; i < 15; i += 1) {
      engine.update(baseTick({ dt: 0.1, activeInspectionObjectId: 'chair' }));
    }
    const a44Ov = engine.update(
      baseTick({ dt: 0.1, activeInspectionObjectId: 'chair' })
    );
    assert.ok((a44Ov.chairElevationOffset ?? 0) > 10);
    assert.equal(engine.getInstance('A44')?.symptomVisible, true);

    engine.loadScenario(createSingleAnomalyScenario('A45'));
    const a45Far = engine.update(
      baseTick({ dt: 0.1, playerGround: { x: 700, y: 400 } })
    );
    assert.equal(a45Far.chairEmptyHidden, undefined);
    const a45Near = engine.update(
      baseTick({ dt: 0.1, playerGround: { x: 380, y: 290 } })
    );
    assert.equal(a45Near.chairEmptyHidden, true);
    assert.equal(engine.getInstance('A45')?.symptomVisible, true);

    // The replacements are world clues, gated by visible observation.
    for (const [id, objectId] of [
      ['A11', 'door'],
      ['A46', 'bed'],
      ['A47', 'window'],
      ['A48', 'television'],
    ]) {
      assert.ok(id && objectId);
      engine.loadScenario(createSingleAnomalyScenario(id));
      for (let i = 0; i < 90; i += 1)
        engine.update(
          baseTick({
            playerGround: { x: 900, y: 600 },
            windowCurtainsOpen: false,
          })
        );
      assert.equal(
        engine.getInstance(id)?.symptomVisible,
        false,
        `${id}: hidden/unobserved`
      );
      let visible = engine.update(baseTick());
      for (let i = 0; i < 10; i += 1)
        visible = engine.update(
          baseTick({
            activeInspectionObjectId: objectId,
            tvIsOn: true,
            tvChannel: 'room',
            windowCurtainsOpen: true,
          })
        );
      assert.equal(engine.getInstance(id)?.symptomVisible, true, id);
      if (id === 'A11') assert.equal(visible.doorHandleLeft, true);
      if (id === 'A46') assert.equal(visible.bedPattern, 'circles');
      if (id === 'A47') assert.equal(visible.windowMode, 'two-moons');
      if (id === 'A48') assert.equal(visible.tvFeedOverride, 'rotated-room');
    }

    // Clean reset clears all Batch 5 overrides
    engine.loadScenario(createSingleAnomalyScenario('A01'));
    const resetOv = engine.update(baseTick({ dt: 0.1 }));
    assert.equal(resetOv.bedUnderneathBumpActive, undefined);
    assert.equal(resetOv.bedPillowFloating, undefined);
    assert.equal(resetOv.bedImpossibleExtended, undefined);
    assert.equal(resetOv.deskEndlessPageActive, undefined);
    assert.equal(resetOv.deskRewritingText, undefined);
    assert.equal(resetOv.deskMugTilted, undefined);
    assert.equal(resetOv.deskMugCount, undefined);
    assert.equal(resetOv.chairFacingDir, undefined);
    assert.equal(resetOv.chairElevationOffset, undefined);
    assert.equal(resetOv.chairEmptyHidden, undefined);
    assert.equal(resetOv.doorHandleLeft, undefined);
    assert.equal(resetOv.bedPattern, undefined);
    assert.equal(resetOv.windowMode, undefined);
    assert.equal(resetOv.tvFeedOverride, undefined);
  });
});
