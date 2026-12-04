const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const out = 'docs/screenshots/ui-mirror';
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
  const results = [];
  try {
    for (const [width, height, dpr] of [
      [1280, 800, 1],
      [1280, 800, 1.25],
      [663, 580, 1.25],
      [390, 844, 3],
      [844, 390, 2],
    ]) {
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
      await page
        .getByRole('button', { name: 'How to Play', exact: true })
        .click();
      const layout = await page.evaluate(() => {
        const body = document.querySelector('.start-menu-body');
        const actions = document.querySelector('.start-menu-actions');
        const panel = document.querySelector('.start-menu-panel');
        body.scrollTop = body.scrollHeight;
        return {
          bodyBottom: body.getBoundingClientRect().bottom,
          actionsTop: actions.getBoundingClientRect().top,
          panelBottom: panel.getBoundingClientRect().bottom,
          panelTop: panel.getBoundingClientRect().top,
          scroll: body.scrollHeight > body.clientHeight,
        };
      });
      assert.ok(layout.bodyBottom <= layout.actionsTop + 1);
      assert.ok(layout.panelBottom <= height && layout.panelTop >= 0);
      await page.screenshot({
        path: `${out}/help-${width}x${height}-${dpr}.png`,
      });
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await page
        .getByRole('button', { name: 'Practice Mode', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Next anomaly', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Previous anomaly', exact: true })
        .click();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await page
        .getByRole('button', { name: "Today's Mystery", exact: true })
        .click();
      await page.waitForTimeout(250);
      const canvas = await page.evaluate(() => {
        const g = window.game;
        const s = g.scene.getScene('BedroomScene');
        s.resetPlayerToPosition({ x: 490, y: 205 });
        return {
          width: g.canvas.width,
          height: g.canvas.height,
          cssWidth: g.canvas.clientWidth,
          bodyWidth: s.playerBody.width,
          headWidth: s.characterVisual.container.list.find(
            (p) => p.texture?.key === 'char:head:s'
          )?.width,
        };
      });
      assert.equal(canvas.width, Math.round(width * Math.min(dpr, 2)));
      assert.equal(canvas.cssWidth, width);
      assert.equal(canvas.bodyWidth, 26);
      assert.equal(canvas.headWidth, 22);
      await page.mouse.click(40, 200);
      await page.evaluate(() => {
        window.keyTrace = [];
        window.addEventListener('keydown', (e) =>
          window.keyTrace.push({ key: e.key, code: e.code, keyCode: e.keyCode })
        );
        const s = window.game.scene.getScene('BedroomScene');
        s.input.on('gameout', () => window.keyTrace.push('gameout'));
      });
      await page.keyboard.down('d');
      const crossings = await page.evaluate(async () => {
        const s = window.game.scene.getScene('BedroomScene');
        const samples = [];
        for (let i = 0; i < 70; i++) {
          await new Promise(requestAnimationFrame);
          samples.push({
            player: s.playerBody.center.x,
            blocked: s.isOverlayBlockingWorld(),
            input: s.inputController.readMovementInput(),
            ...s.mirrorReflection.getLatestState(),
          });
          if (s.playerBody.center.x > 660) break;
        }
        return samples;
      });
      await page.keyboard.up('d');
      let movingSamples = 0;
      for (let i = 1; i < crossings.length; i++) {
        const a = crossings[i - 1],
          b = crossings[i];
        if (b.player > a.player + 0.01 && a.visible && b.visible) {
          assert.ok(
            b.worldX > a.worldX,
            'reflection must move whenever player moves across glass'
          );
          movingSamples++;
        }
      }
      if (movingSamples <= 3)
        console.log(
          'CROSSING DEBUG',
          crossings[0],
          crossings.at(-1),
          await page.evaluate(() => ({
            trace: window.keyTrace,
            enabled:
              window.game.scene.getScene('BedroomScene').input.keyboard.enabled,
            manager: window.game.input.keyboard.enabled,
            keys: window.game.scene
              .getScene('BedroomScene')
              .inputController.keys.right.map((k) => ({
                enabled: k.enabled,
                code: k.keyCode,
              })),
          }))
        );
      assert.ok(movingSamples > 3);
      await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.resetPlayerToPosition({ x: 576, y: 205 });
      });
      await page.waitForTimeout(100);
      await page.screenshot({
        path: `${out}/room-${width}x${height}-${dpr}.png`,
      });
      const observe = await page.evaluate(() => {
        const prompt =
          window.game.scene.getScene('BedroomScene').interactionPrompt;
        return {
          x: prompt.pillContainer.x + prompt.primaryBg.x,
          y: prompt.pillContainer.y + prompt.primaryBg.y,
        };
      });
      assert.ok(
        observe.y - 13 >= (width < 760 ? 90 : 62),
        'world prompt must clear the HUD rows'
      );
      await page.mouse.click(observe.x, observe.y);
      await page.waitForFunction(() =>
        window.game.scene.getScene('BedroomScene').inspectionModal.isOpen()
      );
      await page.screenshot({
        path: `${out}/mirror-${width}x${height}-${dpr}.png`,
      });
      const close = await page.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        const m = s.inspectionModal;
        return {
          x: m.panel.x + m.closeTopBg.x * m.panel.scaleX,
          y: m.panel.y + m.closeTopBg.y * m.panel.scaleY,
        };
      });
      await page.mouse.click(close.x, close.y);
      await page.waitForFunction(
        () =>
          !window.game.scene.getScene('BedroomScene').inspectionModal.isOpen()
      );
      await page.keyboard.down('a');
      await page.waitForFunction(
        () =>
          window.game.scene.getScene('BedroomScene').playerBody.center.x < 575,
        undefined,
        { timeout: 5000 }
      );
      await page.keyboard.up('a');
      assert.ok(
        await page.evaluate(
          () =>
            window.game.scene.getScene('BedroomScene').playerBody.center.x < 575
        )
      );
      await page.setViewportSize({ width: height, height: width });
      await page.waitForFunction(
        (expected) => window.game.canvas.width === expected,
        Math.round(height * Math.min(dpr, 2))
      );
      const resized = await page.evaluate(() => ({
        canvasWidth: window.game.canvas.width,
        cssWidth: window.game.canvas.clientWidth,
        panelX:
          window.game.scene.getScene('BedroomScene').inspectionModal.panel.x,
      }));
      assert.equal(resized.canvasWidth, Math.round(height * Math.min(dpr, 2)));
      assert.equal(resized.cssWidth, height);
      assert.ok(Math.abs(resized.panelX - height / 2) < 0.5);
      assert.deepEqual(errors, []);
      results.push({
        width,
        height,
        dpr,
        layout,
        canvas,
        movingSamples,
        resized,
        errors,
      });
      console.log('PASS', width, height, dpr);
      await page.close();
    }
    fs.writeFileSync(
      `${out}/results.json`,
      JSON.stringify(results, null, 2) + '\n'
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
