const { chromium } = require('../../tmp/browser/node_modules/playwright');
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const out = 'docs/screenshots/polish';
fs.mkdirSync(out, { recursive: true });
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
  const errors = [],
    results = [];
  try {
    for (const [width, height] of [
      [780, 640],
      [390, 844],
      [844, 390],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: width === 390 ? 2 : 1,
        hasTouch: width !== 780,
      });
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/api/evaluation-policy', (r) =>
        r.fulfill({ json: { enabled: false } })
      );
      await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
      await page
        .getByRole('button', { name: "Today's Mystery", exact: true })
        .click();
      for (const [id, object, channel] of [
        ['normal', 'television', 'room'],
        ['A03', 'television', 'channel-zero'],
        ['normal', 'window'],
        ['A07', 'window'],
        ['A47', 'window'],
        ['normal', 'mirror'],
        ['normal', 'clock'],
        ['A10', 'chair'],
        ['normal', 'chair'],
        ['normal', 'desk'],
        ['normal', 'wardrobe'],
        ['normal', 'bed'],
      ]) {
        const row = await page.evaluate(
          async ({ id, object, channel }) => {
            const { SCENARIO_NORMAL, createSingleAnomalyScenario } =
              await import('/src/client/core/scenarios.ts');
            const { createPracticeSessionManifest } =
              await import('/src/client/core/sessionManifests.ts');
            const s = window.game.scene.getScene('BedroomScene');
            s.startSessionManifest(
              createPracticeSessionManifest(
                id === 'normal'
                  ? SCENARIO_NORMAL
                  : createSingleAnomalyScenario(id)
              )
            );
            if (object === 'television')
              s.stateStore.setState(object, {
                ...s.stateStore.getState(object),
                isOn: true,
                channel,
              });
            if (object === 'wardrobe')
              s.performObjectActionById(object, 'primary');
            if (object === 'mirror')
              s.resetPlayerToPosition({ x: 560, y: 220 });
            s.openInspectionForObject(object);
            for (let i = 0; i < 100; i++) s.update(performance.now(), 50);
            return {
              id,
              object,
              anomalies: s.anomalyEngine
                .getSnapshots()
                .map((x) => ({ id: x.id, visible: x.symptomVisible })),
              clockNumbers: s.inspectionModal.clockNumbers
                .filter((x) => x.visible)
                .map((x) => x.text),
            };
          },
          { id, object, channel }
        );
        if (object === 'clock') assert.equal(row.clockNumbers.length, 12);
        await page.screenshot({ path: `${out}/${width}-${id}-${object}.png` });
        results.push({ width, ...row });
      }
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.closeActiveInspection();
        s.setSelectedTarget('mirror');
        s.stepZoom('in');
      });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}/${width}-room.png` });
      await page.close();
      console.log('Visual review', width);
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      'tmp/polish-browser-results.json',
      JSON.stringify({ errors, results }, null, 2)
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
