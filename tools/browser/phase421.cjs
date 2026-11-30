const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const out = 'docs/screenshots/phase421';
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {}),
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
  const results = [];
  try {
    for (const [width, height] of [
      [1280, 800],
      [780, 640],
      [390, 844],
      [844, 390],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } });
      const errors = [];
      let providerCalls = 0;
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/api/evaluation-policy', (route) =>
        route.fulfill({ json: { enabled: false } })
      );
      await page.route('**/api/evaluate-deduction', (route) => {
        providerCalls++;
        return route.fulfill({ status: 503, json: { configured: false } });
      });
      await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
      await page.waitForFunction(() =>
        window.game?.scene
          ?.getScenes(true)
          .some((s) => s.sys.settings.key === 'BedroomScene')
      );
      await page.evaluate(async () => {
        const { SESSION_STANDARD_THREE } =
          await import('/src/client/core/sessionManifests.ts');
        const { createSingleAnomalyScenario } =
          await import('/src/client/core/scenarios.ts');
        const s = window.game.scene.getScene('BedroomScene');
        s.startSessionManifest({
          ...SESSION_STANDARD_THREE,
          transitionDurationSeconds: 1.1,
          realities: ['A09', 'A42', 'A18'].map((id, index) => ({
            index,
            label: `Reality ${index + 1}`,
            scenario: createSingleAnomalyScenario(id),
            durationSeconds: 150,
          })),
        });
      });
      for (let reality = 0; reality < 3; reality++) {
        const prep = await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          for (let i = 0; i < 2000; i++)
            s.sessionManager.tick(0.1, s.anomalyEngine);
          return {
            snapshot: s.sessionManager.getSnapshot(),
            anomalies: s.anomalyEngine.getSnapshots(),
          };
        });
        assert.equal(prep.snapshot.state, 'orientation');
        assert.equal(prep.snapshot.currentRealityIndex, reality);
        assert.equal(prep.anomalies.length, 0);
        await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          s.stateStore.setState('wardrobe', {
            ...s.stateStore.getState('wardrobe'),
            isOpen: true,
            interactionCount: 4,
          });
          s.stateStore.setState('television', {
            ...s.stateStore.getState('television'),
            isOn: true,
            channel: 'room',
          });
          s.openInspectionForObject('wardrobe');
        });
        await page.waitForTimeout(150);
        if (reality === 0)
          await page.screenshot({
            path: `${out}/preparation-${width}x${height}.png`,
          });
        await page.evaluate(() =>
          window.game.scene.getScene('BedroomScene').closeActiveInspection()
        );
        const begin = await page.evaluate(() => {
          const b =
            window.game.scene.getScene('BedroomScene').hudOverlay.submitBg;
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        });
        await page.mouse.click(begin.x, begin.y);
        const begun = await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          return {
            snap: s.sessionManager.getSnapshot(),
            wardrobe: s.stateStore.getState('wardrobe'),
          };
        });
        assert.equal(begun.snap.state, 'investigating');
        assert.equal(begun.wardrobe.isOpen, true);
        assert.equal(begun.wardrobe.interactionCount, 0);
        await page.evaluate(() =>
          window.game.scene
            .getScene('BedroomScene')
            .openInspectionForObject('wardrobe')
        );
        const beforeInspection = await page.evaluate(
          () =>
            window.game.scene
              .getScene('BedroomScene')
              .sessionManager.getSnapshot().realityRemainingSeconds
        );
        await page.waitForFunction(
          (previous) =>
            window.game.scene
              .getScene('BedroomScene')
              .sessionManager.getSnapshot().realityRemainingSeconds < previous,
          beforeInspection,
          { timeout: 20000 }
        );
        const afterInspection = await page.evaluate(() =>
          window.game.scene
            .getScene('BedroomScene')
            .sessionManager.getSnapshot()
        );
        assert.ok(
          afterInspection.realityRemainingSeconds < beforeInspection,
          JSON.stringify({
            beforeInspection,
            afterInspection,
            errors,
            debug: await page.evaluate(() => {
              const s = window.game.scene.getScene('BedroomScene');
              return {
                hidden: document.hidden,
                simulationPaused: s.simulationPaused,
                report: s.reportModal.isOpen(),
                loop: window.game.loop.running,
                delta: window.game.loop.delta,
                frame: window.game.loop.frame,
                sys: s.sys.settings.status,
                raf: window.game.loop.raf.isRunning,
              };
            }),
          })
        );
        await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          s.closeActiveInspection();
          s.openReportModal('desk');
        });
        await page.locator('textarea').fill('notebook displaced itself');
        await page.waitForTimeout(50);
        const frozen = await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          return [
            s.sessionManager.getSnapshot().realityRemainingSeconds,
            s.anomalyEngine.getElapsedSeconds(),
            s.anomalyEngine.getEffectiveClockSeconds(),
            s.playerBody.velocity.x,
            s.playerBody.velocity.y,
          ];
        });
        await page.keyboard.type(' wasd + - n e f');
        await page.waitForTimeout(900);
        assert.deepEqual(
          await page.evaluate(() => {
            const s = window.game.scene.getScene('BedroomScene');
            return [
              s.sessionManager.getSnapshot().realityRemainingSeconds,
              s.anomalyEngine.getElapsedSeconds(),
              s.anomalyEngine.getEffectiveClockSeconds(),
              s.playerBody.velocity.x,
              s.playerBody.velocity.y,
            ];
          }),
          frozen
        );
        await page
          .locator('textarea')
          .fill(
            reality === 1
              ? 'there are 3 duplicate mugs'
              : 'notebook displaced itself'
          );
        if (reality === 0) {
          await page.screenshot({
            path: `${out}/writing-${width}x${height}.png`,
          });
          await page.setViewportSize({ width: height, height: width });
          await page.waitForTimeout(80);
          assert.equal(
            await page.locator('textarea').inputValue(),
            'notebook displaced itself'
          );
          await page.setViewportSize({ width, height });
        }
        await page
          .getByRole('button', { name: 'Save report', exact: true })
          .click();
        if (reality === 0) {
          for (let i = 1; i < 5; i++) {
            await page.evaluate(() =>
              window.game.scene.getScene('BedroomScene').openReportModal('desk')
            );
            await page
              .locator('textarea')
              .fill(`The desk report number ${i} describes my observation`);
            await page
              .getByRole('button', { name: 'Save report', exact: true })
              .click();
          }
          await page.evaluate(() =>
            window.game.scene.getScene('BedroomScene').openReportModal('desk')
          );
          await page
            .locator('textarea')
            .fill('A sixth report should be blocked');
          await page
            .getByRole('button', { name: 'Save report', exact: true })
            .click();
          assert.equal(
            await page.evaluate(
              () =>
                window.game.scene
                  .getScene('BedroomScene')
                  .sessionManager.getDraftsForCurrentReality().length
            ),
            5
          );
          await page.evaluate(() => {
            const s = window.game.scene.getScene('BedroomScene');
            s.closeReportModal();
            s.openReportModal(
              'desk',
              s.sessionManager.getDraftsForCurrentReality()[0]
            );
          });
          await page
            .locator('textarea')
            .fill('notebook and mug keep switchingd places');
          await page
            .getByRole('button', { name: 'Update report', exact: true })
            .click();
          assert.equal(
            await page.evaluate(() => {
              const s = window.game.scene.getScene('BedroomScene');
              return s.sessionManager.removeDraftDeduction(
                s.sessionManager.getDraftsForCurrentReality()[4].id
              ).ok;
            }),
            true
          );
        }
        await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          s.closeReportModal();
          s.sessionManager.enterFinalizingPhase(
            s.anomalyEngine,
            undefined,
            true
          );
          s.openReportModal('desk');
        });
        const finalBefore = await page.evaluate(
          () =>
            window.game.scene
              .getScene('BedroomScene')
              .sessionManager.getSnapshot().finalizingRemainingSeconds
        );
        await page.waitForTimeout(900);
        assert.ok(
          (await page.evaluate(
            () =>
              window.game.scene
                .getScene('BedroomScene')
                .sessionManager.getSnapshot().finalizingRemainingSeconds
          )) < finalBefore
        );
        await page.evaluate(() => {
          const s = window.game.scene.getScene('BedroomScene');
          for (let i = 0; i < 700; i++) s.update(0, 100);
        });
      }
      await page.waitForTimeout(200);
      assert.equal(
        await page.evaluate(() =>
          window.game.scene.getScene('BedroomScene').sessionManager.getState()
        ),
        'completed'
      );
      await page.screenshot({ path: `${out}/results-${width}x${height}.png` });
      await page
        .getByRole('button', { name: 'Review Investigation', exact: true })
        .click();
      const bounds = await page.locator('.nl-results-panel').boundingBox();
      assert.ok(
        bounds.x >= 0 &&
          bounds.y >= 0 &&
          bounds.x + bounds.width <= width + 1 &&
          bounds.y + bounds.height <= height + 1
      );
      await page.locator('.nl-results-scroll').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await page.screenshot({ path: `${out}/review-${width}x${height}.png` });
      assert.equal(providerCalls, 0);
      assert.deepEqual(errors, []);
      results.push({
        viewport: `${width}x${height}`,
        realities: 3,
        preparation: true,
        inspectionTimer: true,
        reportPause: true,
        reportLimit: 5,
        editing: true,
        deletion: true,
        resizePreservesText: true,
        finalizationContinues: true,
        reviewBounded: true,
        pageErrors: errors,
        providerCalls,
      });
      console.log(JSON.stringify(results.at(-1)));
      await page.close();
    }
    fs.writeFileSync(
      'docs/screenshots/phase421/browser-results.json',
      JSON.stringify(
        {
          method:
            'Chromium software WebGL; real scene and DOM, fixed test scenarios, accelerated countdown completion; no Reddit embedding or physical keyboard tests',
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
