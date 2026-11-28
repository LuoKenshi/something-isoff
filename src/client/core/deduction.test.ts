import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AnomalyEngine } from './anomalyEngine.ts';
import { BEDROOM_ROOM } from './bedroomRoom.ts';
import { validateDeduction } from './deduction.ts';
import { InvestigationLog } from './investigationLog.ts';
import {
  createSingleAnomalyScenario,
  SCENARIO_NORMAL,
  SCENARIO_TIME_INFECTION,
} from './scenarios.ts';

void describe('deduction & extended notebook', async () => {
  await it('rejects deductions on normal baseline and insufficient unrevealed anomalies', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(SCENARIO_NORMAL);

    const onNormal = validateDeduction(
      { objectId: 'mirror', deductionId: 'mirror:independent-reflection' },
      engine
    );
    assert.equal(onNormal.status, 'incorrect');

    engine.loadScenario(createSingleAnomalyScenario('A03'));
    const unrevealed = validateDeduction(
      { objectId: 'television', deductionId: 'television:impossible-room' },
      engine
    );
    assert.equal(unrevealed.status, 'insufficient-evidence');
  });

  await it('validates correct discoveries and catches duplicate submissions', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(createSingleAnomalyScenario('A07'));
    engine.update({
      dt: 0.1,
      playerGround: { x: 368, y: 210 },
      playerFacing: 'n',
      playerIsMoving: false,
      activeInspectionObjectId: null,
      lampIsOn: true,
      wardrobeIsOpen: false,
      doorIsOpen: false,
      pillowLifted: false,
      tvIsOn: false,
      tvChannel: 'weather',
    });

    const first = validateDeduction(
      { objectId: 'window', deductionId: 'window:upside-down' },
      engine
    );
    assert.equal(first.status, 'correct');
    assert.equal(first.matchedAnomalyId, 'A07');

    engine.markResolved('A07');
    const second = validateDeduction(
      { objectId: 'window', deductionId: 'window:upside-down' },
      engine
    );
    assert.equal(second.status, 'duplicate');
  });

  await it('supports partial and confirmed compound deductions for A12 Time Infection', () => {
    const engine = new AnomalyEngine(BEDROOM_ROOM);
    engine.loadScenario(SCENARIO_TIME_INFECTION);

    for (let i = 0; i < 22; i += 1) {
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
    }

    // Reporting reversed clock alone gives partial-compound
    const partial = validateDeduction(
      { objectId: 'clock', deductionId: 'clock:running-backwards' },
      engine
    );
    assert.equal(partial.status, 'partial-compound');

    // Trigger and wait for delayed revert on lamp
    engine.notifyObjectAction('lamp', 'primary', false, false, 'player');
    for (let i = 0; i < 32; i += 1) {
      engine.update({
        dt: 0.1,
        playerGround: { x: 458, y: 416 },
        playerFacing: 's',
        playerIsMoving: false,
        activeInspectionObjectId: null,
        lampIsOn: false,
        wardrobeIsOpen: false,
        doorIsOpen: false,
        pillowLifted: false,
        tvIsOn: false,
        tvChannel: 'weather',
      });
    }

    const confirmed = validateDeduction(
      {
        objectId: 'clock',
        deductionId: 'compound:time-infection',
        linkedObjectId: 'lamp',
      },
      engine
    );
    assert.equal(confirmed.status, 'confirmed-compound');
    assert.equal(confirmed.matchedAnomalyId, 'A12');
  });

  await it('paginates all 50 notebook records and keeps fictional entries out of authentic evidence', () => {
    const log = new InvestigationLog();
    for (let i = 0; i < 12; i += 1) {
      log.addRecord({
        objectId: 'lamp',
        objectLabel: 'Table Lamp',
        actionPerformed: `Toggle ${i}`,
        stateSummary: 'Lamp toggled',
        timestampSeconds: i,
        kind: 'interaction',
      });
    }

    log.addRecord({
      objectId: 'notebook',
      objectLabel: 'Unknown',
      actionPerformed: 'I already checked behind the wardrobe.',
      stateSummary: 'Fictional',
      timestampSeconds: 15,
      kind: 'fictional',
      verified: false,
    });

    const page1 = log.getPage(0, 4, 'all');
    const page4 = log.getPage(3, 4, 'all');
    assert.equal(page1.totalPages, 4);
    assert.equal(page1.items.length, 4);
    assert.equal(page4.items.length, 1);

    // Authentic records must exclude fictional A11 note
    assert.equal(log.getAuthenticRecords().length, 12);
    assert.equal(log.getRecords('notes').length, 1);
  });
});
