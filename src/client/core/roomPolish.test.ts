import assert from 'node:assert/strict';
import { it } from 'node:test';
import { AudioCadence } from './audioCadence.ts';
import { TutorialController } from './tutorial.ts';
import {
  SESSION_TUTORIAL,
  validateSessionManifest,
} from './sessionManifests.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { createSingleAnomalyScenario } from './scenarios.ts';
import {
  applyObjectAction,
  computeClockReading,
  SessionObjectStateStore,
} from './objectState.ts';

void it('tutorial has no anomaly instances and progresses on completed actions without interpreting a clue', () => {
  assert.ok(validateSessionManifest(SESSION_TUTORIAL, BEDROOM_ROOM).valid);
  assert.ok(
    SESSION_TUTORIAL.realities.every((r) => r.scenario.anomalies.length === 0)
  );
  const bad = {
    ...SESSION_TUTORIAL,
    realities: [
      {
        index: 0,
        label: 'bad',
        scenario: createSingleAnomalyScenario('A07'),
        durationSeconds: 0,
      },
    ],
  };
  assert.equal(validateSessionManifest(bad, BEDROOM_ROOM).valid, false);
  const tutorial = new TutorialController();
  tutorial.start();
  tutorial.onObjectInspected();
  assert.equal(tutorial.getCurrentStep()?.id, 'move');
  tutorial.onPlayerMoved(40);
  assert.equal(tutorial.getCurrentStep()?.id, 'interact');
  tutorial.onObjectInspected();
  assert.equal(tutorial.getCurrentStep()?.id, 'interact');
  tutorial.onObjectInteracted();
  assert.equal(tutorial.getCurrentStep()?.id, 'inspect');
  tutorial.onObjectInspected();
  assert.equal(tutorial.getCurrentStep()?.id, 'camera');
  tutorial.onCameraZoomed(false);
  assert.equal(tutorial.getCurrentStep()?.id, 'camera');
  tutorial.onCameraZoomed(true);
  tutorial.onCameraZoomed(false);
  tutorial.onMenuOpened();
  tutorial.onDraftRecorded('mirror', '', '   ');
  assert.equal(tutorial.getCurrentStep()?.id, 'report');
  tutorial.onDraftRecorded('desk', '', 'There is a book on the desk.');
  assert.equal(tutorial.getCurrentStep()?.id, 'submit');
  tutorial.onRealitySubmitted();
  assert.equal(tutorial.isComplete(), true);
  tutorial.start();
  assert.equal(tutorial.getCurrentStep()?.id, 'move');
});

void it('foley follows resolved movement, surface and effective clock, with no collision or pause footsteps', () => {
  const cadence = new AudioCadence();
  assert.equal(cadence.step(20, true, false), null);
  assert.equal(cadence.step(10, true, false), 'footstep-wood');
  assert.equal(cadence.step(20, true, true), null);
  assert.equal(cadence.step(10, true, true), 'footstep-rug');
  assert.equal(cadence.step(100, false, false), null);
  assert.equal(cadence.clock(10, true), null);
  assert.equal(cadence.clock(11, true), 'clock-tick');
  assert.equal(cadence.clock(11, true), null);
  assert.equal(cadence.clock(10, true), 'clock-tick');
  assert.equal(cadence.clock(12, false), null);
  cadence.reset();
  assert.equal(cadence.clock(100, true), null);
});

void it('object sound cues distinguish actual opening, closing, page turns and fabric actions', () => {
  const store = new SessionObjectStateStore(BEDROOM_ROOM),
    clock = computeClockReading(0, 0);
  const action = (object: string, id = 'primary') =>
    applyObjectAction(store, BEDROOM_ROOM, object, id, clock);
  assert.equal(action('door')?.audioCue, 'door-open');
  assert.equal(action('door')?.audioCue, 'door-close');
  assert.equal(action('wardrobe')?.audioCue, 'wardrobe-open');
  assert.equal(action('wardrobe')?.audioCue, 'wardrobe-close');
  assert.equal(action('desk', 'inspect_notebook')?.audioCue, 'book-open');
  assert.equal(action('desk', 'turn_page')?.audioCue, 'page-turn');
  assert.equal(action('desk', 'close_notebook')?.audioCue, 'book-close');
  assert.equal(action('window', 'toggle_curtains')?.audioCue, 'curtains');
  assert.equal(action('bed')?.audioCue, 'pillow-move');
});
