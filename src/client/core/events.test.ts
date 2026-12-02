import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TypedEventBus, type GameplayEventMap } from './events.ts';
void describe('gameplay events', async () => {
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
