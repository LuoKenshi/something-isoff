const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const fs = require('node:fs');
const assert = require('node:assert/strict');
const stage = process.argv[2] || 'current';
(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [],
    sessions = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/evaluation-policy', (r) =>
    r.fulfill({ json: { enabled: false } })
  );
  try {
    await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
    for (let index = 0; index < 16; index++) {
      if (index === 8) await page.reload();
      else if (index > 0)
        await page.evaluate(() =>
          window.game.scene.getScene('BedroomScene').returnToReadyMenu('home')
        );
      // Always use the production Play button/manifest factory. Navigation back
      // to menu is harness-driven; full pause/abandon clicks are tested separately.
      await page
        .getByRole('button', { name: /^(Today\x27s Mystery|Continue)$/ })
        .click();
      await page.waitForFunction(
        () =>
          window.game.scene
            .getScene('BedroomScene')
            .sessionManager.getState() === 'orientation'
      );
      sessions.push(
        await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          return {
            manifest: s.sessionManager.getManifest(),
            state: s.sessionManager.getSnapshot(),
            preparationAnomalies: s.anomalyEngine.getSnapshots().length,
          };
        })
      );
    }
    assert.equal(new Set(sessions.map((s) => s.manifest.id)).size, 1);
    assert.ok(sessions.every((s) => s.preparationAnomalies === 0));
    assert.deepEqual(errors, []);
    fs.mkdirSync('docs/benchmarks/refinement', { recursive: true });
    fs.writeFileSync(
      `docs/benchmarks/refinement/consecutive-play-${stage}.json`,
      JSON.stringify({ stage, errors, sessions }, null, 2)
    );
    console.log(
      JSON.stringify({
        stage,
        sessions: sessions.length,
        uniqueManifestIds: new Set(sessions.map((s) => s.manifest.id)).size,
        errors,
      })
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
