const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
  const results = [];
  try {
    for (const [width, height] of [
      [390, 844],
      [844, 390],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: 2,
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/api/evaluation-policy', (r) =>
        r.fulfill({ json: { enabled: false } })
      );
      await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
      await page
        .getByRole('button', { name: "Today's Mystery", exact: true })
        .click();
      await page.evaluate(async () => {
        const { generateCompatibleScenario } =
          await import('/src/client/core/scenarioGenerator.ts');
        const { evaluateRealitySubmission, aggregateSessionEvaluation } =
          await import('/src/client/core/deduction.ts');
        const { AnomalyEngine } =
          await import('/src/client/core/anomalyEngine.ts');
        const { BEDROOM_ROOM } =
          await import('/src/client/core/bedroomRoom.ts');
        const scenario = generateCompatibleScenario({
          id: 'capacity-5',
          label: 'Capacity',
          seed: 'capacity-5',
          targetCount: 5,
        });
        const engine = new AnomalyEngine(BEDROOM_ROOM);
        engine.loadScenario(scenario);
        const drafts = Array.from({ length: 7 }, (_, i) => ({
          id: `r-${i}`,
          objectId: 'room',
          reportText: `Something seems unusual ${i}.`,
          deductionId: '',
          createdAtSeconds: 1,
          updatedAtSeconds: 1,
        }));
        const result = evaluateRealitySubmission({
          realityIndex: 0,
          realityLabel: 'Capacity',
          scenario,
          durationUsedSeconds: 150,
          timedOut: true,
          declaredStable: false,
          drafts,
          anomalySnapshots: engine.getSnapshots(),
        });
        const summary = aggregateSessionEvaluation({
          sessionId: 'review-capacity',
          sessionLabel: 'Capacity review',
          mode: 'standard',
          status: 'completed',
          totalRealities: 3,
          totalInvestigationSeconds: 450,
          realityResults: [
            result,
            { ...result, realityIndex: 1, realityNumber: 2 },
            { ...result, realityIndex: 2, realityNumber: 3 },
          ],
        });
        const s = window.game.scene.getScene('BedroomScene');
        s.returnToReadyMenu('home');
        s.startMenuOverlay.setVisible(false);
        s.resultsModal.open(summary);
      });
      await page
        .getByRole('button', { name: 'Review Investigation', exact: true })
        .click();
      assert.equal(await page.locator('.nl-missed-card').count(), 5);
      assert.equal(await page.locator('.nl-deduction-card').count(), 7);
      await page.locator('.nl-missed-card').last().scrollIntoViewIfNeeded();
      assert.equal(
        await page.locator('.nl-missed-card').last().isVisible(),
        true
      );
      await page.screenshot({
        path: `docs/screenshots/refinement/${width}-five-missed.png`,
      });
      assert.deepEqual(errors, []);
      results.push({ width, height, reports: 7, missed: 5, errors });
      await page.close();
    }
    fs.writeFileSync(
      'docs/benchmarks/refinement/browser-capacity.json',
      JSON.stringify(
        {
          method:
            'Pure production evaluator creates 21-report/three-reality summary fixture; actual DOM review scroll checked at DPR2.',
          results,
        },
        null,
        2
      ) + '\n'
    );
    console.log(results);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
