// Development-only Chromium regression harness. No Reddit credentials or live AI.
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const out = process.env.BROWSER_SCREENSHOT_DIR || 'docs/screenshots/refinement';
fs.mkdirSync(out, { recursive: true });
const configurations = [
  [1280, 800, 1],
  [780, 640, 1],
  [390, 844, 2],
  [844, 390, 2],
];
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
    for (const [width, height, dpr] of configurations) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: dpr,
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/api/evaluation-policy', (r) =>
        r.fulfill({ json: { enabled: false } })
      );
      await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
      const button = (name) => page.getByRole('button', { name, exact: true });
      const state = () =>
        page.evaluate(() =>
          window.game.scene
            .getScene('BedroomScene')
            .sessionManager.getSnapshot()
        );
      const menu = async () => {
        const b = await page.evaluate(() => {
          const b = window.game.scene
            .getScene('BedroomScene')
            .hudOverlay.menu.getBounds();
          return { x: b.centerX, y: b.centerY };
        });
        await page.mouse.click(b.x, b.y);
        await button('Resume').waitFor();
      };
      // Play and menu/report navigation use real production controls. World time is
      // advanced explicitly only for transitions and visual activation fixtures.
      await button("Today's Mystery").click();
      assert.equal((await state()).state, 'orientation');
      assert.equal(
        await page.evaluate(
          () =>
            window.game.scene
              .getScene('BedroomScene')
              .anomalyEngine.getSnapshots().length
        ),
        0
      );
      await menu();
      assert.equal(await button('Reports').isDisabled(), true);
      assert.equal(await button('Submit').isDisabled(), true);
      await page.screenshot({ path: `${out}/${width}-preparation-menu.png` });
      await button('Resume').click();
      for (let reality = 0; reality < 3; reality++) {
        const b = await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          const b = s.hudOverlay.prep.list
            .find((x) => x.text === 'Begin')
            .getBounds();
          return { x: b.centerX, y: b.centerY };
        });
        await page.mouse.click(b.x, b.y);
        assert.equal((await state()).state, 'investigating');
        await menu();
        const before = await state();
        const worldBefore = await page.evaluate(() =>
          window.game.scene
            .getScene('BedroomScene')
            .anomalyEngine.getElapsedSeconds()
        );
        await page.waitForTimeout(300);
        assert.equal(
          (await state()).realityRemainingSeconds,
          before.realityRemainingSeconds
        );
        assert.equal(
          await page.evaluate(() =>
            window.game.scene
              .getScene('BedroomScene')
              .anomalyEngine.getElapsedSeconds()
          ),
          worldBefore
        );
        await button('Reports').click();
        if (reality === 0) {
          await button('New report').click();
          await page
            .locator('textarea')
            .fill('An unfinished thought about the clock.');
          await button('Close report').click();
          await button('New report').click();
          assert.equal(
            await page.locator('textarea').inputValue(),
            'An unfinished thought about the clock.'
          );
          await page.locator('textarea').fill('The clock hands run backwards.');
          await page.locator('select').selectOption('clock');
          await button('Save report').click();
          for (let i = 1; i < 7; i++) {
            await button('New report').click();
            await page
              .locator('textarea')
              .fill(`Something seems unusual number ${i}.`);
            await button('Save report').click();
          }
          assert.equal(await button('New report').isDisabled(), true);
          assert.equal(await page.locator('.report-review-row').count(), 7);
          await button('Edit').first().click();
          await page
            .locator('textarea')
            .fill('The clock is running in reverse.');
          await button('Update report').click();
          await button('Delete').last().click();
          assert.equal(await page.locator('.report-review-row').count(), 6);
          await button('New report').click();
          await page.locator('textarea').fill('Something else seems unusual.');
          await button('Save report').click();
          await page.screenshot({ path: `${out}/${width}-seven-reports.png` });
          await button('Back to menu').click();
          assert.equal((await state()).paused, true);
          await button('Resume').click();
          await page.evaluate(() =>
            window.game.scene
              .getScene('BedroomScene')
              .openInspectionForObject('desk')
          );
          const inspectionTime = (await state()).realityRemainingSeconds;
          await page.evaluate(() => {
            const s = window.game.scene.getScene('BedroomScene');
            for (let i = 0; i < 10; i++) s.update(performance.now(), 50);
          });
          assert.ok((await state()).realityRemainingSeconds < inspectionTime);
          await page.evaluate(() =>
            window.game.scene.getScene('BedroomScene').closeActiveInspection()
          );
          await menu();
        } else {
          if (reality === 1) await button('Nothing seems out of place').click();
          else
            assert.ok(
              await page
                .getByText('No assessment saved.', { exact: false })
                .isVisible()
            );
          await button('Back to menu').click();
        }
        await button('Submit').click();
        await button('Submit reality').click();
        assert.equal((await state()).state, 'finalizing_deductions');
        if (reality === 0) {
          const remaining = (await state()).finalizingRemainingSeconds;
          await button('Back to menu').click();
          await page.waitForTimeout(450);
          await button('Reports').click();
          assert.ok((await state()).finalizingRemainingSeconds < remaining);
          await page.screenshot({ path: `${out}/${width}-finalizing.png` });
        }
        await button('Finish now').click();
        if (reality < 2) {
          await page.evaluate(() => {
            const s = window.game.scene.getScene('BedroomScene');
            for (let i = 0; i < 100; i++) s.update(performance.now(), 50);
          });
          assert.equal((await state()).state, 'orientation');
        }
      }
      assert.equal((await state()).state, 'completed');
      await button('Review Investigation').waitFor();
      await button('Review Investigation').click();
      await page.screenshot({ path: `${out}/${width}-review.png` });
      await button('Main Menu').click();
      assert.equal(await button('Practice').count(), 0);
      assert.equal(await button('Review Log').count(), 0);
      await button("Today's Mystery").click();
      await menu();
      await button('Abandon').click();
      await button('Abandon investigation').click();
      assert.equal((await state()).state, 'ready');
      // A background gap must expire the existing deadline, not reset or pause it.
      await button("Today's Mystery").click();
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.sessionManager.finishOrientation();
        s.openPauseMenu();
      });
      await button('Submit').click();
      await button('Submit reality').click();
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.previousFrameWallTime = performance.now() - 31000;
        s.update(performance.now(), 16);
      });
      assert.notEqual((await state()).state, 'finalizing_deductions');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth
      );
      assert.equal(overflow, false);
      assert.deepEqual(errors, []);
      results.push({
        width,
        height,
        dpr,
        completedRealities: 3,
        reportsInFirstReality: 7,
        pageErrors: errors,
        horizontalOverflow: overflow,
      });
      console.log(JSON.stringify(results.at(-1)));
      await page.close();
    }
    fs.writeFileSync(
      process.env.BROWSER_RESULTS_FILE ||
        'docs/benchmarks/refinement/browser-flow.json',
      JSON.stringify(
        {
          method:
            'Headless Chromium SwiftShader; real UI actions, harness-driven transition time and background-gap simulation; not a Reddit device test.',
          results,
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
