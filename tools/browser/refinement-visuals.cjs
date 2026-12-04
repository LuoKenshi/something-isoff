const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const fs = require('node:fs');
const assert = require('node:assert/strict');
const out = 'docs/screenshots/refinement';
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
  const rows = [];
  const errors = [];
  try {
    for (const width of [780, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 780 ? 640 : 844 },
        deviceScaleFactor: width === 390 ? 2 : 1,
      });
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/api/evaluation-policy', (r) =>
        r.fulfill({ json: { enabled: false } })
      );
      await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
      await page
        .getByRole('button', { name: "Today's Mystery", exact: true })
        .click();
      for (const [id, object, action] of [
        ['normal', 'desk', 'inspect_mug'],
        ['A41', 'desk', 'inspect_mug'],
        ['A42', 'desk', 'inspect_mug'],
        ['normal', 'desk', 'inspect_notebook'],
        ['A39', 'desk', 'inspect_notebook'],
        ['A40', 'desk', 'inspect_notebook'],
        ['normal', 'chair', null],
        ['A44', 'chair', null],
        ['normal', 'door', null],
        ['A11', 'door', null],
        ['normal', 'bed', null],
        ['A46', 'bed', null],
        ['normal', 'window', null],
        ['A47', 'window', null],
        ['normal', 'television', null],
        ['A48', 'television', null],
      ]) {
        const result = await page.evaluate(
          async ({ id, object, action }) => {
            const { createSingleAnomalyScenario, SCENARIO_NORMAL } =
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
              s.stateStore.setState('television', {
                ...s.stateStore.getState('television'),
                isOn: true,
                channel: 'room',
              });
            s.openInspectionForObject(object);
            if (action) s.performObjectActionById(object, action);
            const first = s.inspectionModal.notebookTexts.map((x) => x.text);
            if (action === 'inspect_notebook' && id !== 'A40') {
              s.performObjectActionById('desk', 'turn_page');
              s.performObjectActionById('desk', 'turn_page');
            }
            for (let i = 0; i < 160; i++) s.update(performance.now(), 50);
            const after = s.inspectionModal.notebookTexts.map((x) => x.text);
            const motion = s.inspectionModal.pageTurnRemaining;
            s.inspectionModal.setReducedMotion(true);
            if (action === 'inspect_notebook')
              s.performObjectActionById('desk', 'turn_page');
            const reduced = s.inspectionModal.pageTurnRemaining;
            s.inspectionModal.setReducedMotion(false);
            return {
              id,
              object,
              action,
              first,
              after,
              motion,
              reduced,
              elapsed: s.anomalyEngine.getElapsedSeconds(),
              snapshots: s.anomalyEngine
                .getSnapshots()
                .map((x) => ({ id: x.id, visible: x.symptomVisible })),
            };
          },
          { id, object, action }
        );
        assert.equal(result.reduced, 0);
        if (id !== 'normal')
          assert.equal(result.snapshots[0].visible, true, id);
        else assert.equal(result.snapshots.length, 0);
        await page.screenshot({
          path: `${out}/${width}-${id}-${action || object}-inspection.png`,
        });
        await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          s.closeActiveInspection();
          s.stepZoom('in');
          for (let i = 0; i < 15; i++) s.update(performance.now(), 50);
        });
        await page.screenshot({
          path: `${out}/${width}-${id}-${action || object}-world.png`,
        });
        rows.push({ width, ...result });
      }
      await page.close();
      console.log(`Visual fixtures complete at ${width}px`);
    }
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      'docs/benchmarks/refinement/browser-visuals.json',
      JSON.stringify(
        {
          method:
            'Development single-anomaly fixtures; simulation advanced through scene.update; screenshots in Chromium SwiftShader at DPR1/2. Not manual Reddit evidence.',
          errors,
          rows,
        },
        null,
        2
      ) + '\n'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
