import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { StartupController } from './core/startupController.ts';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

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
  void it('serves byte-identical source artwork', () => {
    for (const name of ['loading screen', 'main menu']) {
      assert.deepEqual(
        readFileSync(
          resolve(
            ROOT_DIR,
            'public/branding/sio-' + name.replace(' ', '-') + '.png'
          )
        ),
        readFileSync(resolve(ROOT_DIR, 'docs/branding/sio ' + name + '.png'))
      );
    }
  });
  void it('renders lightweight HTML loading overlay without top-level Phaser import and removes Practice Mode', () => {
    const gameHtml = readFileSync(
      resolve(ROOT_DIR, 'src/client/game.html'),
      'utf8'
    );
    assert.match(gameHtml, /id="loading-screen"/);
    assert.match(
      gameHtml,
      /src="\/branding\/sio-loading-screen\.lossless\.webp"/
    );
    assert.match(
      gameHtml,
      /href="\/branding\/sio-loading-screen\.lossless\.webp"/
    );
    assert.match(gameHtml, /id="loading-retry-button"/);

    const gameTs = readFileSync(
      resolve(ROOT_DIR, 'src/client/game.ts'),
      'utf8'
    );
    assert.doesNotMatch(gameTs, /^import\s+.*from\s+['"]phaser['"]/m);
    assert.match(gameTs, /import\('\.\/createGame\.ts'\)/);
    assert.match(gameTs, /StartMenuOverlay/);

    const menuTs = readFileSync(
      resolve(ROOT_DIR, 'src/client/ui/startMenuOverlay.ts'),
      'utf8'
    );
    assert.match(menuTs, /\/branding\/sio-main-menu\.lossless\.webp/);
    assert.match(menuTs, /Today's Mystery/);
    assert.match(menuTs, /How to Play/);
    assert.match(menuTs, /Tutorial/);
    assert.match(menuTs, /Leaderboard/);
    assert.match(menuTs, /readBoard/);
    assert.doesNotMatch(menuTs, /Practice Mode/i);
  });
});
