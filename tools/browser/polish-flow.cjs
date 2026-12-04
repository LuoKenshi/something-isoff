// Development-only tutorial, action-dock and local audio integration checks.
const { chromium } = require('../../tmp/browser/node_modules/playwright');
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
      [780, 640],
      [390, 844],
      [844, 390],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: width !== 780,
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
        const { SESSION_TUTORIAL } =
          await import('/src/client/core/sessionManifests.ts');
        window.game.scene
          .getScene('BedroomScene')
          .startSessionManifest(SESSION_TUTORIAL);
      });
      const step = () =>
        page.evaluate(
          () =>
            window.game.scene
              .getScene('BedroomScene')
              .tutorialController.getCurrentStep()?.id
        );
      assert.equal(await step(), 'move');
      await page.keyboard.down('ArrowDown');
      await page.waitForFunction(
        () =>
          window.game.scene
            .getScene('BedroomScene')
            .tutorialController.getCurrentStep()?.id === 'interact',
        {},
        { timeout: 10000 }
      );
      await page.keyboard.up('ArrowDown');
      assert.equal(await step(), 'interact');
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.resetPlayerToPosition({ x: 174, y: 220 });
      });
      await page.waitForTimeout(300);
      await page.keyboard.press('e', { delay: 200 });
      await page.waitForFunction(
        () =>
          window.game.scene
            .getScene('BedroomScene')
            .tutorialController.getCurrentStep()?.id === 'inspect'
      );
      assert.equal(await step(), 'inspect');
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.resetPlayerToPosition({ x: 498, y: 210 });
      });
      await page.waitForTimeout(300);
      await page.keyboard.press('e', { delay: 200 });
      await page.waitForFunction(
        () =>
          window.game.scene
            .getScene('BedroomScene')
            .tutorialController.getCurrentStep()?.id === 'camera'
      );
      assert.equal(await step(), 'camera');
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.closeActiveInspection();
        s.stepZoom('in');
        s.resetToOverview();
      });
      assert.equal(await step(), 'menu');
      await page.evaluate(() =>
        window.game.scene.getScene('BedroomScene').openPauseMenu()
      );
      assert.equal(await step(), 'report');
      const button = (name) => page.getByRole('button', { name, exact: true });
      await button('Sound: On').click();
      await button('Sound: Off').click();
      await button('Reports').click();
      await button('New report').click();
      await page
        .locator('textarea')
        .fill('The clock has twelve numbers around its face.');
      await page.locator('select').selectOption('clock');
      await button('Save report').click();
      assert.equal(await step(), 'submit');
      await button('Nothing seems out of place').click();
      await button('Confirm: clear reports and mark stable').click();
      await button('Submit reality').click();
      await button('Submit reality').click();
      assert.equal(
        await page.evaluate(() =>
          window.game.scene
            .getScene('BedroomScene')
            .tutorialController.isComplete()
        ),
        true
      );
      const audio = await page.evaluate(async () => {
        const s = window.game.scene.getScene('BedroomScene');
        const { SCENARIO_NORMAL } =
          await import('/src/client/core/scenarios.ts');
        const { createPracticeSessionManifest } =
          await import('/src/client/core/sessionManifests.ts');
        s.startSessionManifest(createPracticeSessionManifest(SCENARIO_NORMAL));
        const a = s.soundService;
        const buffers = await Promise.all([...a.buffers.values()]);
        a.setPaused(false);
        a.playCue('door-open');
        await new Promise((r) => setTimeout(r, 20));
        const playing = a.voices.size;
        a.setPaused(true);
        const paused = a.voices.size;
        return {
          decoded: buffers.filter((b) => b && b.duration > 0).length,
          playing,
          paused,
        };
      });
      assert.equal(audio.decoded, 17);
      assert.ok(audio.playing > 0);
      assert.equal(audio.paused, 0);
      await page.evaluate(async () => {
        const { SCENARIO_NORMAL } =
          await import('/src/client/core/scenarios.ts');
        const { createPracticeSessionManifest } =
          await import('/src/client/core/sessionManifests.ts');
        const s = window.game.scene.getScene('BedroomScene');
        s.startSessionManifest(createPracticeSessionManifest(SCENARIO_NORMAL));
        s.resetPlayerToPosition({ x: 576, y: 220 });
      });
      await page.waitForTimeout(150);
      await page.waitForFunction(
        () =>
          window.game.scene.getScene('BedroomScene').interactionPrompt
            .pillContainer.visible,
        {},
        { timeout: 5000 }
      );
      const dock = await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        const p = s.interactionPrompt;
        return {
          visible: p.pillContainer.visible,
          x: p.pillContainer.x,
          y: p.pillContainer.y,
        };
      });
      assert.equal(dock.visible, true);
      assert.ok(dock.y > height / 2 && dock.y < height);
      await page.screenshot({
        path: `docs/screenshots/polish/${width}-action-dock.png`,
      });
      assert.deepEqual(errors, []);
      results.push({ width, height, audio, dock, errors });
      await page.close();
      console.log('Tutorial, dock and audio passed', width);
    }
    fs.writeFileSync(
      'tmp/polish-flow-results.json',
      JSON.stringify(results, null, 2)
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
