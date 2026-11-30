import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_ANOMALY_REGISTRY } from './anomalyDefinitions.ts';
import { AnomalyEngine, type AnomalyTickContext } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { evaluateRealitySubmission } from './deduction.ts';
import { TypedEventBus, type GameplayEventMap } from './events.ts';
import { InvestigationLog } from './investigationLog.ts';
import { DEFAULT_CLOCK_START_SECONDS } from './objectState.ts';
import {
  ALL_LOCAL_SESSION_MANIFESTS,
  createPracticeSessionManifest,
  createSeededMixedSession,
  SESSION_COMPOUND_TEST,
  SESSION_NORMAL_TEST,
  SESSION_PRACTICE_UNTIMED,
  SESSION_STANDARD_THREE,
  SESSION_TUTORIAL,
  validateSessionManifest,
} from './sessionManifests.ts';
import { InvestigationSessionManager } from './sessionManager.ts';
import type { SessionManifest } from './sessionTypes.ts';
import { TutorialController } from './tutorial.ts';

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

void describe('Phase 4 session manifests, progression & evaluation', async () => {
  await it('validates all authored local manifests and deterministic seeded configurations', () => {
    for (const manifest of [
      ...ALL_LOCAL_SESSION_MANIFESTS,
      SESSION_TUTORIAL,
      createSeededMixedSession('seed-alpha'),
    ]) {
      const check = validateSessionManifest(
        manifest,
        BEDROOM_ROOM,
        DEFAULT_ANOMALY_REGISTRY
      );
      assert.equal(
        check.valid,
        true,
        `${manifest.id}: ${check.errors.join('; ')}`
      );
    }

    const mixA = createSeededMixedSession('det-seed-42');
    const mixB = createSeededMixedSession('det-seed-42');
    assert.deepEqual(
      mixA.realities.map((r) => r.scenario.id),
      mixB.realities.map((r) => r.scenario.id)
    );

    const invalid: SessionManifest = {
      ...SESSION_STANDARD_THREE,
      id: '',
      environmentId: 'other-room',
      orientationDurationSeconds: -5,
      maxDeductionsPerReality: 0,
      realities: [
        {
          ...SESSION_STANDARD_THREE.realities[0]!,
          index: 0,
          durationSeconds: -1,
        },
        {
          ...SESSION_STANDARD_THREE.realities[0]!,
          index: 0,
          durationSeconds: 10,
        },
      ],
    };
    const badCheck = validateSessionManifest(
      invalid,
      BEDROOM_ROOM,
      DEFAULT_ANOMALY_REGISTRY
    );
    assert.equal(badCheck.valid, false);
    assert.ok(badCheck.errors.length >= 4);
  });

  await it('enforces valid state transitions, orientation completion, pause/resume, and temporal clock independence', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    const manager = new InvestigationSessionManager(
      SESSION_STANDARD_THREE,
      DEFAULT_ANOMALY_REGISTRY,
      {
        onLoadScenario: (sc) => {
          engine.loadScenario(sc);
        },
      }
    );

    // Reject invalid transitions from ready state
    assert.equal(manager.finishOrientation().ok, false);
    assert.equal(manager.submitCurrentReality(engine).ok, false);
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'lamp',
        deductionId: 'lamp:wrong-shadow',
      }).ok,
      false
    );

    assert.equal(manager.startSession(SESSION_STANDARD_THREE).ok, true);
    assert.equal(manager.getState(), 'orientation');
    assert.equal(manager.getSnapshot().orientationRemainingSeconds, null);

    // Deductions disabled during unlimited Look around preparation
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'lamp',
        deductionId: 'lamp:wrong-shadow',
      }).ok,
      false
    );

    // Unlimited preparation never auto-expires; player finishes explicitly with Begin
    for (let i = 0; i < 600; i += 1) {
      manager.tick(0.1, engine);
    }
    assert.equal(manager.getState(), 'orientation');

    manager.finishOrientation();
    for (let i = 0; i < 20; i += 1) {
      manager.tick(0.1, engine);
      if (manager.getState() === 'investigating') break;
    }
    assert.equal(manager.getState(), 'investigating');
    assert.equal(manager.getSnapshot().currentRealityIndex, 0);

    // Pause blocks countdown progression during investigation
    const beforePause = manager.getSnapshot().realityRemainingSeconds!;
    manager.setPaused(true);
    manager.tick(0.1, engine);
    assert.equal(manager.getSnapshot().realityRemainingSeconds, beforePause);
    manager.setPaused(false);

    // Temporal anomaly reversing fictional clock never rewinds or alters session countdown
    engine.loadScenario(SESSION_COMPOUND_TEST.realities[0]!.scenario);
    for (let i = 0; i < 55; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    const clockAfterA12 = engine.getEffectiveClockSeconds();
    assert.ok(clockAfterA12 < DEFAULT_CLOCK_START_SECONDS);

    const remBefore = manager.getSnapshot().realityRemainingSeconds!;
    manager.tick(0.1, engine);
    assert.ok(manager.getSnapshot().realityRemainingSeconds! < remBefore);
  });

  await it('enforces draft limits, edit/delete, duplicate prevention, and stable declaration mutual exclusivity', () => {
    const manager = new InvestigationSessionManager({
      ...SESSION_NORMAL_TEST,
      preparationUntimed: false,
      orientationDurationSeconds: 0,
      transitionDurationSeconds: 0,
    });
    manager.startSession();
    assert.equal(manager.getState(), 'investigating');

    const d1 = manager.addDraftDeduction({
      objectId: 'mirror',
      deductionId: 'mirror:independent-reflection',
    });
    assert.equal(d1.ok, true);

    // Reject duplicate draft
    const dup = manager.addDraftDeduction({
      objectId: 'mirror',
      deductionId: 'mirror:independent-reflection',
    });
    assert.equal(dup.ok, false);

    // Edit existing draft cleanly
    if (d1.ok) {
      assert.equal(
        manager.updateDraftDeduction(d1.draft.id, {
          objectId: 'window',
          deductionId: 'window:upside-down',
        }).ok,
        true
      );
      assert.equal(manager.getDraftsForCurrentReality()[0]?.objectId, 'window');
    }

    // Five reports, independent of anomaly count.
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'lamp',
        deductionId: 'lamp:wrong-shadow',
      }).ok,
      true
    );
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'door',
        deductionId: 'door:loops-to-room',
      }).ok,
      true
    );
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'chair',
        reportText: 'chair floats',
      }).ok,
      true
    );
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'desk',
        reportText: 'mugs duplicate',
      }).ok,
      true
    );
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'bed',
        deductionId: 'bed:changing-pillow-note',
      }).ok,
      false
    );

    // Stable declaration requires explicit confirmation to clear existing drafts
    assert.equal(manager.setStableDeclaration(true, false).ok, false);
    assert.equal(manager.setStableDeclaration(true, true).ok, true);
    assert.equal(manager.isCurrentRealityDeclaredStable(), true);
    assert.equal(manager.getDraftsForCurrentReality().length, 0);

    // Adding a deduction clears stable declaration cleanly
    assert.equal(
      manager.addDraftDeduction({
        objectId: 'lamp',
        deductionId: 'lamp:wrong-shadow',
      }).ok,
      true
    );
    assert.equal(manager.isCurrentRealityDeclaredStable(), false);
  });

  await it('evaluates reality submissions accurately, preserves evidence across transitions, and prevents duplicate compound credits', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    const manager = new InvestigationSessionManager(
      {
        ...SESSION_STANDARD_THREE,
        preparationUntimed: false,
        orientationDurationSeconds: 0,
        transitionDurationSeconds: 0,
      },
      DEFAULT_ANOMALY_REGISTRY,
      {
        onLoadScenario: (sc) => {
          engine.loadScenario(sc);
        },
      }
    );

    manager.startSession();

    // Reality 1 (A04 + A05): trigger A04 observable, leave A05 un-triggered (guessed!)
    engine.update(baseTick({ lampIsOn: true }));
    manager.addDraftDeduction({
      objectId: 'lamp',
      deductionId: 'lamp:wrong-shadow',
    });
    manager.addDraftDeduction({
      objectId: 'wardrobe',
      deductionId: 'wardrobe:nested-copies',
    });
    assert.equal(manager.submitCurrentReality(engine).ok, true);
    // Re-submitting before transition finishes or twice is blocked; reality already moved to 1
    assert.equal(manager.getSnapshot().currentRealityIndex, 1);

    // Reality 2 (A01 + A03): let exploration (150s) + finalisation (30s) expire with NO assessment
    for (let i = 0; i < 1550; i += 1) {
      manager.tick(0.1, engine);
      if (manager.getState() === 'finalizing_deductions') break;
    }
    assert.equal(manager.getState(), 'finalizing_deductions');
    assert.equal(manager.isExplorationFrozen(), true);
    assert.equal(manager.closeReview().ok, false);

    for (let i = 0; i < 350; i += 1) {
      manager.tick(0.1, engine);
      if (manager.getSnapshot().currentRealityIndex === 2) break;
    }
    assert.equal(manager.getSnapshot().currentRealityIndex, 2);

    // Reality 3 (A12 + A11): trigger A12 revert and submit partial + TWO confirmed A12 claims
    for (let i = 0; i < 25; i += 1) {
      engine.update(baseTick({ dt: 0.1 }));
    }
    engine.notifyObjectAction('lamp', 'primary', false, false, 'player');
    for (let i = 0; i < 35; i += 1) {
      engine.update(baseTick({ dt: 0.1, lampIsOn: false }));
    }

    manager.addDraftDeduction({
      objectId: 'clock',
      deductionId: 'clock:running-backwards',
    });
    manager.addDraftDeduction({
      objectId: 'clock',
      deductionId: 'compound:time-infection',
      linkedObjectId: 'lamp',
    });
    manager.addDraftDeduction({
      objectId: 'lamp',
      deductionId: 'compound:time-infection',
      linkedObjectId: 'clock',
    });
    assert.equal(manager.submitCurrentReality(engine).ok, true);
    assert.equal(manager.getState(), 'completed');

    const summary = manager.getFinalSummary();
    assert.ok(summary !== null);
    assert.equal(summary.status, 'completed');
    assert.equal(summary.realitiesCompleted, 3);
    assert.equal(summary.correctStableDeclarations, 0);
    assert.equal(summary.noAssessmentCount, 1);
    assert.equal(summary.confirmedCompounds, 1);
    assert.equal(summary.partialCompounds, 0);
    assert.equal(summary.correctDiscoveries, 2); // A04 + A12 counted once!
    assert.equal(summary.insufficientEvidenceDeductions, 1); // un-triggered A05 guess
    assert.equal(
      summary.realityResults[0]?.anomalyBreakdown.find(
        (a) => a.anomalyId === 'A05'
      )?.rejectedForInsufficientEvidence,
      true
    );
  });

  await it('handles correct/incorrect stable declarations, abandonment, practice separation, tutorial, locked logs, and event cleanup', () => {
    // 1. Correct vs Incorrect stable declarations
    const stableCorrect = evaluateRealitySubmission({
      realityIndex: 0,
      realityLabel: 'R1',
      scenario: SESSION_NORMAL_TEST.realities[0]!.scenario,
      durationUsedSeconds: 12,
      timedOut: false,
      declaredStable: true,
      drafts: [],
      anomalySnapshots: [],
    });
    assert.equal(stableCorrect.stableOutcome, 'correct-stable');

    // 2. Abandonment retains partial results and prevents further submissions
    const manager = new InvestigationSessionManager({
      ...SESSION_NORMAL_TEST,
      preparationUntimed: false,
      orientationDurationSeconds: 0,
      transitionDurationSeconds: 0,
    });
    manager.startSession();
    manager.setStableDeclaration(true, true);
    manager.submitCurrentReality();
    assert.equal(manager.abandonSession().ok, true);
    assert.equal(manager.getState(), 'abandoned');
    assert.equal(manager.getFinalSummary()?.realitiesCompleted, 1);
    assert.equal(manager.getFinalSummary()?.correctStableDeclarations, 1);
    assert.equal(manager.submitCurrentReality().ok, false);

    // 3. Practice separation vs standard rules
    assert.equal(SESSION_PRACTICE_UNTIMED.timingEnabled, false);
    assert.equal(SESSION_PRACTICE_UNTIMED.allowDeveloperControls, true);
    assert.equal(SESSION_STANDARD_THREE.timingEnabled, true);
    assert.equal(SESSION_STANDARD_THREE.allowDeveloperControls, false);
    assert.equal(createPracticeSessionManifest().mode, 'practice');

    // 4. Tutorial progression
    const tutorial = new TutorialController();
    tutorial.start();
    assert.equal(tutorial.getCurrentStep()?.id, 'move');
    tutorial.onPlayerMoved(40);
    assert.equal(tutorial.getCurrentStep()?.id, 'interact');
    tutorial.onObjectInteracted();
    assert.equal(tutorial.getCurrentStep()?.id, 'inspect');
    tutorial.onObjectInspected();
    assert.equal(tutorial.getCurrentStep()?.id, 'camera');
    tutorial.onCameraZoomed(true);
    tutorial.onCameraZoomed(false);
    assert.equal(tutorial.getCurrentStep()?.id, 'notebook');
    tutorial.onNotebookOpened();
    assert.equal(tutorial.getCurrentStep()?.id, 'report');
    tutorial.onDraftRecorded('window', 'window:upside-down');
    assert.equal(tutorial.getCurrentStep()?.id, 'submit');
    tutorial.onRealitySubmitted();
    assert.equal(tutorial.isActive(), false);

    // 5. Locked records & event bus cleanup
    const log = new InvestigationLog();
    const rec = log.addRecord({
      objectId: 'lamp',
      objectLabel: 'Table Lamp',
      actionPerformed: 'Draft',
      stateSummary: 'Saved draft',
      timestampSeconds: 5,
      kind: 'deduction',
      realityNumber: 1,
      draftId: 'draft-0-1',
    });
    log.lockRealityRecords(1);
    assert.equal(log.removeRecord(rec.id), false);
    assert.equal(log.removeByDraftId('draft-0-1'), false);

    const bus = new TypedEventBus<GameplayEventMap>();
    let count = 0;
    bus.on('sessionCompleted', () => {
      count += 1;
    });
    bus.clear();
    bus.emit('sessionCompleted', {
      sessionId: 'x',
      realitiesCompleted: 1,
      accuracyPercent: 100,
    });
    assert.equal(count, 0);
  });
});
