import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isEditableTextElement,
  isTextInputFocused,
} from '../input/inputIsolation.ts';
import { AnomalyEngine } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import {
  SESSION_STANDARD_THREE,
  SESSION_TUTORIAL,
} from './sessionManifests.ts';
import { InvestigationSessionManager } from './sessionManager.ts';
import { TutorialController } from './tutorial.ts';

void describe('Input isolation, unlimited Look around / 150s / 30s finalisation lock & natural-language tutorial', async () => {
  await it('isolates gameplay hotkeys/movement whenever editable DOM inputs hold focus', () => {
    assert.equal(isEditableTextElement({ tagName: 'textarea' }), true);
    assert.equal(isEditableTextElement({ tagName: 'INPUT' }), true);
    assert.equal(isEditableTextElement({ tagName: 'SELECT' }), true);
    assert.equal(
      isEditableTextElement({ tagName: 'DIV', isContentEditable: true }),
      true
    );
    assert.equal(isEditableTextElement({ tagName: 'CANVAS' }), false);
    assert.equal(isEditableTextElement(null), false);

    assert.equal(
      isTextInputFocused({ activeElement: { tagName: 'TEXTAREA' } }),
      true
    );
    assert.equal(
      isTextInputFocused({ activeElement: { tagName: 'BODY' } }),
      false
    );
  });

  await it('enforces unlimited Look around preparation, 150s exploration, and 30s frozen finalizing_deductions window', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    const manager = new InvestigationSessionManager(
      SESSION_STANDARD_THREE,
      undefined,
      {
        onLoadScenario: (sc) => {
          engine.loadScenario(sc);
        },
      }
    );

    manager.startSession();
    assert.equal(manager.getState(), 'orientation');
    assert.equal(manager.getSnapshot().orientationRemainingSeconds, null);
    // Ticking during unlimited Look around must never auto-start Reality 1
    for (let i = 0; i < 600; i += 1) {
      manager.tick(0.1, engine);
    }
    assert.equal(manager.getState(), 'orientation');
    manager.finishOrientation();
    for (let i = 0; i < 15; i += 1) {
      manager.tick(0.1, engine);
      if (manager.getState() === 'investigating') break;
    }
    assert.equal(manager.getState(), 'investigating');
    assert.equal(manager.getSnapshot().realityRemainingSeconds, 150);

    // Observe A04 lamp shadow before exploration expires
    engine.update({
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
    });

    // Advance 150s exploration to expiration -> must enter finalizing_deductions with 30s countdown
    for (let i = 0; i < 1550; i += 1) {
      manager.tick(0.1, engine);
      if (manager.getState() === 'finalizing_deductions') break;
    }
    assert.equal(manager.getState(), 'finalizing_deductions');
    assert.equal(manager.isExplorationFrozen(), true);
    assert.ok(manager.getSnapshot().finalizingRemainingSeconds <= 30);

    // Cannot return to room during finalisation
    assert.equal(manager.closeReview().ok, false);
    assert.equal(manager.openReview().ok, false);

    // Can still record/edit/delete natural-language drafts during finalisation
    const added = manager.addDraftDeduction({
      objectId: 'lamp',
      additionalObjectIds: ['chair'],
      reportText: 'The chair shadow points straight toward the lamp.',
    });
    assert.equal(added.ok, true);

    if (added.ok) {
      assert.equal(added.draft.reportText.length > 0, true);
      const updated = manager.updateDraftDeduction(added.draft.id, {
        objectId: 'lamp',
        additionalObjectIds: ['chair'],
        reportText:
          'With the lamp on, the chair shadow faces the light source.',
      });
      assert.equal(updated.ok, true);
    }

    // Confirm early advances cleanly with frozen evidence evaluated
    assert.equal(manager.submitCurrentReality(engine).ok, true);
    const lockedR1 = manager.getLockedResults()[0];
    assert.ok(lockedR1 !== undefined);
    assert.equal(lockedR1.discoveredCount, 1);
    assert.equal(
      lockedR1.lockedDeductions[0]?.reportText,
      'With the lamp on, the chair shadow faces the light source.'
    );
  });

  await it('advances tutorial report step from natural-language A07 observation', () => {
    const tutorial = new TutorialController();
    tutorial.start();
    tutorial.onPlayerMoved(50);
    tutorial.onObjectInteracted();
    tutorial.onObjectInspected();
    tutorial.onCameraZoomed(true);
    tutorial.onCameraZoomed(false);
    tutorial.onNotebookOpened();
    assert.equal(tutorial.getCurrentStep()?.id, 'report');

    tutorial.onDraftRecorded(
      'window',
      '',
      'Everything outside the window is completely upside down.'
    );
    assert.equal(tutorial.getCurrentStep()?.id, 'submit');

    tutorial.onRealitySubmitted();
    assert.equal(tutorial.isComplete(), true);
    assert.equal(SESSION_TUTORIAL.mode, 'tutorial');
  });
});
