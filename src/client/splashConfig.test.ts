import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readWebpVp8xDimensions(buffer: Buffer): {
  width: number;
  height: number;
} {
  assert.ok(buffer.length >= 30, 'WebP file too short');
  assert.equal(buffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(buffer.subarray(8, 12).toString('ascii'), 'WEBP');
  assert.equal(buffer.subarray(12, 16).toString('ascii'), 'VP8X');

  const b24 = buffer[24];
  const b25 = buffer[25];
  const b26 = buffer[26];
  const b27 = buffer[27];
  const b28 = buffer[28];
  const b29 = buffer[29];

  assert.ok(
    b24 !== undefined &&
      b25 !== undefined &&
      b26 !== undefined &&
      b27 !== undefined &&
      b28 !== undefined &&
      b29 !== undefined,
    'Missing VP8X canvas dimension bytes'
  );

  return {
    width: (b24 | (b25 << 8) | (b26 << 16)) + 1,
    height: (b27 | (b28 << 8) | (b29 << 16)) + 1,
  };
}

void describe('custom Reddit inline launch screen configuration', () => {
  void it('configures devvit.json default entrypoint for tall dark-navy inline launch and game expanded mode', () => {
    const raw = readFileSync(resolve(ROOT_DIR, 'devvit.json'), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    assert.ok(isRecord(parsed));

    const post = parsed['post'];
    assert.ok(isRecord(post));
    assert.equal(post['dir'], 'dist/client');

    const entrypoints = post['entrypoints'];
    assert.ok(isRecord(entrypoints));

    const defaultEntry = entrypoints['default'];
    assert.ok(isRecord(defaultEntry));
    assert.equal(defaultEntry['inline'], true);
    assert.equal(defaultEntry['entry'], 'splash.html');
    assert.equal(defaultEntry['height'], 'tall');

    const styles = defaultEntry['styles'];
    assert.ok(isRecord(styles));
    assert.equal(styles['backgroundColor'], '#080e1aff');
    assert.equal(styles['backgroundColorDark'], '#080e1aff');

    const gameEntry = entrypoints['game'];
    assert.ok(isRecord(gameEntry));
    assert.equal(gameEntry['entry'], 'game.html');
  });

  void it('includes the supplied 2048x2048 WebP launch artwork at public/branding/sio-start-screen.webp', () => {
    const webp = readFileSync(
      resolve(ROOT_DIR, 'public/branding/sio-start-screen.webp')
    );
    const dimensions = readWebpVp8xDimensions(webp);
    assert.equal(dimensions.width, 2048);
    assert.equal(dimensions.height, 2048);
  });

  void it('renders only the artwork stage and semantic Start button in splash.html without Phaser or starter chrome', () => {
    const html = readFileSync(
      resolve(ROOT_DIR, 'src/client/splash.html'),
      'utf8'
    );
    assert.match(html, /src="\/branding\/sio-start-screen\.webp"/);
    assert.match(html, /id="start-button"/);
    assert.match(html, /aria-label="Start Something isoff"/);
    assert.doesNotMatch(html, /snoo\.png|r\/Devvit|Discord|Docs/);

    const splashTs = readFileSync(
      resolve(ROOT_DIR, 'src/client/splash.ts'),
      'utf8'
    );
    assert.match(splashTs, /requestExpandedMode\(event,\s*'game'\)/);
    assert.doesNotMatch(splashTs, /from\s+['"]phaser['"]/i);
  });
});
