import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { StartupController } from './core/startupController.ts';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function readJpegDimensions(buffer: Buffer): {
  readonly width: number;
  readonly height: number;
} {
  assert.ok(buffer.length > 4, 'JPEG file too short');
  assert.equal(buffer[0], 0xff);
  assert.equal(buffer[1], 0xd8);

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === undefined) break;
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      offset += 2;
      continue;
    }
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      return { width, height };
    }
    offset += 2 + segmentLength;
  }

  throw new Error('Could not locate JPEG SOF dimensions');
}

void describe('StartupController state machine', () => {
  void it('tracks monotonic initialization progress and guards against stale retries', () => {
    const controller = new StartupController();
    assert.equal(controller.getSnapshot().phase, 'idle');

    const firstAttempt = controller.beginAttempt();
    assert.equal(firstAttempt, 1);
    assert.equal(controller.getSnapshot().phase, 'loading');
    assert.equal(controller.getSnapshot().progress, 0.1);

    assert.equal(controller.reportProgress(firstAttempt, 0.6, 'Loading'), true);
    assert.equal(
      controller.reportProgress(firstAttempt, 0.2, 'Backwards'),
      true
    );
    assert.equal(controller.getSnapshot().progress, 0.6);

    assert.equal(
      controller.markFailed(firstAttempt, 'Network interruption'),
      true
    );
    assert.equal(controller.getSnapshot().phase, 'error');
    assert.equal(controller.getSnapshot().errorMessage, 'Network interruption');

    const retryAttempt = controller.beginAttempt();
    assert.equal(retryAttempt, 2);
    assert.equal(controller.getSnapshot().phase, 'loading');
    assert.equal(controller.getSnapshot().errorMessage, null);

    // Late progress from aborted first attempt must be ignored
    assert.equal(controller.reportProgress(firstAttempt, 0.99), false);
    assert.equal(controller.getSnapshot().progress, 0.1);

    assert.equal(controller.markReady(retryAttempt), true);
    assert.equal(controller.getSnapshot().phase, 'ready');
    assert.equal(controller.getSnapshot().progress, 1);
    assert.equal(controller.markFailed(retryAttempt, 'Late failure'), false);
  });
});

void describe('expanded loading screen and main menu artwork configuration', () => {
  void it('preserves unmodified 1024x1024 loading and main menu JPEG artwork assets', () => {
    const loadingJpg = readFileSync(
      resolve(ROOT_DIR, 'public/branding/sio-loading-screen.jpg')
    );
    assert.deepEqual(readJpegDimensions(loadingJpg), {
      width: 1024,
      height: 1024,
    });

    const menuJpg = readFileSync(
      resolve(ROOT_DIR, 'public/branding/sio-main-menu.jpg')
    );
    assert.deepEqual(readJpegDimensions(menuJpg), {
      width: 1024,
      height: 1024,
    });
  });

  void it('renders lightweight HTML loading overlay without top-level Phaser import and removes Practice Mode', () => {
    const gameHtml = readFileSync(
      resolve(ROOT_DIR, 'src/client/game.html'),
      'utf8'
    );
    assert.match(gameHtml, /id="loading-screen"/);
    assert.match(gameHtml, /src="\/branding\/sio-loading-screen\.jpg"/);
    assert.match(gameHtml, /href="\/branding\/sio-main-menu\.jpg"/);
    assert.match(gameHtml, /id="loading-retry-button"/);

    const gameTs = readFileSync(
      resolve(ROOT_DIR, 'src/client/game.ts'),
      'utf8'
    );
    assert.doesNotMatch(gameTs, /^import\s+.*from\s+['"]phaser['"]/m);
    assert.match(gameTs, /import\('\.\/createGame\.ts'\)/);

    const menuTs = readFileSync(
      resolve(ROOT_DIR, 'src/client/ui/startMenuOverlay.ts'),
      'utf8'
    );
    assert.match(menuTs, /\/branding\/sio-main-menu\.jpg/);
    assert.match(menuTs, /Today's Mystery/);
    assert.match(menuTs, /How to Play/);
    assert.match(menuTs, /Tutorial/);
    assert.match(menuTs, /Leaderboard/);
    assert.match(menuTs, /Daily rankings are coming soon\./);
    assert.doesNotMatch(menuTs, /Practice Mode/i);
  });
});
