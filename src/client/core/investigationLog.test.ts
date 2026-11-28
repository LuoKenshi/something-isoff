import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TypedEventBus, type GameplayEventMap } from './events.ts';
import { InvestigationLog } from './investigationLog.ts';

void describe('investigationLog & events', async () => {
  await it('records unverified observations and supports removal and full reset', () => {
    const log = new InvestigationLog();
    assert.equal(log.getRecords().length, 0);

    const rec1 = log.addRecord({
      objectId: 'lamp',
      objectLabel: 'Table Lamp',
      actionPerformed: 'Switched off',
      stateSummary: 'Table lamp is switched off.',
      timestampSeconds: 15,
      kind: 'interaction',
    });

    const rec2 = log.addRecord({
      objectId: 'mirror',
      objectLabel: 'Wall Mirror',
      actionPerformed: 'Observation reported',
      stateSummary: 'Reflects the bedroom clearly.',
      timestampSeconds: 42,
      kind: 'report',
    });

    assert.equal(rec1.verified, false);
    assert.equal(rec1.clockFormatted, '10:10:15');
    assert.equal(rec2.kind, 'report');
    assert.equal(log.getRecords().length, 2);

    assert.equal(log.removeRecord(rec1.id), true);
    assert.equal(log.getRecords().length, 1);

    log.clear();
    assert.equal(log.getRecords().length, 0);
  });

  await it('emits and cleans up typed gameplay events without leaks', () => {
    const bus = new TypedEventBus<GameplayEventMap>();
    const seen: string[] = [];

    const unsub = bus.on('interactionTargetChanged', (payload) => {
      seen.push(payload.nextObjectId ?? 'none');
    });

    bus.emit('interactionTargetChanged', {
      previousObjectId: null,
      nextObjectId: 'mirror',
      actionLabel: 'Observe mirror',
    });
    assert.deepEqual(seen, ['mirror']);

    unsub();
    bus.emit('interactionTargetChanged', {
      previousObjectId: 'mirror',
      nextObjectId: 'clock',
      actionLabel: 'Inspect clock',
    });
    assert.deepEqual(seen, ['mirror']);

    bus.on('investigationReset', () => {
      seen.push('reset');
    });
    bus.clear();
    bus.emit('investigationReset', { timestampSeconds: 0 });
    assert.deepEqual(seen, ['mirror']);
  });
});
