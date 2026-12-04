const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const out = 'docs/screenshots/physics-realism';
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
      [1280, 800, 1.25],
      [390, 844, 3],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: dpr,
      });
      const errors = [];
      page.on('pageerror', (e) => {
        errors.push(e.message);
        console.log('PAGE ERROR', e.message);
      });
      await page.route('**/api/evaluation-policy', (r) =>
        r.fulfill({ json: { enabled: false } })
      );
      await page.goto('http://127.0.0.1:5173/tools/browser/harness.html');
      await page
        .getByRole('button', { name: "Today's Mystery", exact: true })
        .click();
      await page.waitForFunction(
        () =>
          !window.game.scene.getScene('BedroomScene').isOverlayBlockingWorld()
      );
      const depths = [];
      for (const y of [194, 210, 299, 301, 400, 500, 630]) {
        await page.evaluate(
          (y) =>
            window.game.scene
              .getScene('BedroomScene')
              .resetPlayerToPosition({ x: 576, y }),
          y
        );
        await page.waitForTimeout(120);
        const reflection = await page.evaluate(() =>
          window.game.scene
            .getScene('BedroomScene')
            .mirrorReflection.getLatestState()
        );
        assert.equal(reflection.visible, true, `visible at ${y}`);
        depths.push({ y, scale: reflection.scale, alpha: reflection.alpha });
        if (y === 210 || y === 500)
          await page.screenshot({
            path: `${out}/mirror-depth-${y}-${width}.png`,
          });
      }
      for (let i = 1; i < depths.length; i++)
        assert.ok(depths[i].scale < depths[i - 1].scale);
      await page.evaluate(() =>
        window.game.scene
          .getScene('BedroomScene')
          .resetPlayerToPosition({ x: 576, y: 210 })
      );
      await page.waitForFunction(() => {
        const s = window.game.scene.getScene('BedroomScene');
        return (
          s.selectedTargetId === 'mirror' &&
          s.interactionPrompt.pillContainer.visible
        );
      });
      const prompt = await page.evaluate(() => {
        const p = window.game.scene.getScene('BedroomScene').interactionPrompt;
        return {
          x: p.pillContainer.x + p.primaryBg.x,
          y: p.pillContainer.y + p.primaryBg.y,
        };
      });
      await page.mouse.click(prompt.x, prompt.y);
      await page
        .waitForFunction(() =>
          window.game.scene.getScene('BedroomScene').inspectionModal.isOpen()
        )
        .catch(async (e) => {
          console.log(
            'INSPECTION DEBUG',
            prompt,
            errors,
            await page.evaluate(() => {
              const s = window.game.scene.getScene('BedroomScene');
              return {
                target: s.selectedTargetId,
                log: s.observationLogOverlay.isOpen(),
                pointer: {
                  x: s.input.activePointer.x,
                  y: s.input.activePointer.y,
                },
                prompt: {
                  x: s.interactionPrompt.pillContainer.x,
                  y: s.interactionPrompt.pillContainer.y,
                },
                open: s.inspectionModal.isOpen(),
              };
            })
          );
          await page.screenshot({ path: `${out}/inspection-failure.png` });
          throw e;
        });
      await page.screenshot({ path: `${out}/mirror-inspection-${width}.png` });
      await page.evaluate(() =>
        window.game.scene.getScene('BedroomScene').inspectionModal.close()
      );
      if (width === 1280) {
        await page.mouse.click(40, 200);
        const props = await page.evaluate(async () => {
          const { resolveFootprintWorldRect } =
            await import('/src/client/core/roomValidation.ts');
          return window.game.scene
            .getScene('BedroomScene')
            .room.objects.flatMap((o) => {
              const r = resolveFootprintWorldRect(o);
              return r ? [{ id: o.id, ...r }] : [];
            });
        });
        for (const prop of props) {
          await page.evaluate(
            (p) =>
              window.game.scene
                .getScene('BedroomScene')
                .resetPlayerToPosition({ x: p.x + 18, y: p.y + p.height + 50 }),
            prop
          );
          await page.keyboard.down('w');
          await page.waitForFunction(
            (bottom) =>
              window.game.scene.getScene('BedroomScene').playerBody.top <=
              bottom + 0.5,
            prop.y + prop.height,
            { timeout: 10000 }
          );
          await page.waitForTimeout(400);
          const contact = await page.evaluate(() => {
            const s = window.game.scene.getScene('BedroomScene');
            return {
              top: s.playerBody.top,
              moving: s.mirrorReflection.getLatestState().isMoving,
              legs: [
                s.characterVisual.pose.leftLeg.y,
                s.characterVisual.pose.rightLeg.y,
              ],
              arms: [
                s.characterVisual.pose.leftArm.rotation,
                s.characterVisual.pose.rightArm.rotation,
              ],
            };
          });
          await page.keyboard.up('w');
          assert.ok(contact.top >= prop.y + prop.height - 0.5, prop.id);
          assert.equal(
            contact.moving,
            false,
            `${prop.id}: blocked walking must stop`
          );
          assert.deepEqual(
            contact.legs,
            [-18, -18],
            `${prop.id}: player stride stops at contact`
          );
          assert.deepEqual(
            contact.arms,
            [0, 0],
            `${prop.id}: arms stop walking at contact`
          );
          console.log('COLLISION PASS', prop.id);
        }
        const anomalyChecks = await page.evaluate(async () => {
          const { createSingleAnomalyScenario, SCENARIO_NORMAL } =
            await import('/src/client/core/scenarios.ts');
          const { createPracticeSessionManifest } =
            await import('/src/client/core/sessionManifests.ts');
          const s = window.game.scene.getScene('BedroomScene');
          const results = [];
          for (const id of [
            'A01',
            'A13',
            'A14',
            'A15',
            'A16',
            'A10',
            'A38',
            'A43',
            'A44',
            'A45',
          ]) {
            s.startSessionManifest(
              createPracticeSessionManifest(createSingleAnomalyScenario(id))
            );
            s.sessionManager.finishOrientation();
            const pos =
              id === 'A45'
                ? { x: 368, y: 310 }
                : id === 'A10'
                  ? { x: 740, y: 580 }
                  : { x: 576, y: 210 };
            s.resetPlayerToPosition(pos);
            for (let i = 0; i < 70; i++) s.update(0, 100);
            const mirror = s.mirrorReflection.getLatestState();
            const chair = s.renderedObjectsById.get('chair');
            const chairBody = s.staticZonesById.get('chair').body;
            results.push({
              id,
              mirror,
              chairSolid: chairBody.enable,
              chairX: chair.visual.x,
              chairBodyX: chairBody.center.x,
              chairBodyY: chairBody.center.y,
              chairPosition: s.latestOverrides?.chairPosition,
              bedHeight: s.staticZonesById.get('bed').body.height,
            });
          }
          s.startSessionManifest(
            createPracticeSessionManifest(SCENARIO_NORMAL)
          );
          s.sessionManager.finishOrientation();
          s.update(0, 100);
          results.push({
            id: 'reset',
            chairSolid: s.staticZonesById.get('chair').body.enable,
            bedHeight: s.staticZonesById.get('bed').body.height,
          });
          return results;
        });
        assert.equal(
          anomalyChecks.find((x) => x.id === 'A14').mirror.visible,
          false
        );
        assert.ok(
          anomalyChecks.find((x) => x.id === 'A01').mirror.armWaveAngle !==
            undefined
        );
        assert.ok(
          anomalyChecks.find((x) => x.id === 'A15').mirror.appearanceVariant
        );
        assert.equal(
          anomalyChecks.find((x) => x.id === 'A16').mirror.extraFigureVisible,
          true
        );
        assert.equal(
          anomalyChecks.find((x) => x.id === 'A45').chairSolid,
          false
        );
        assert.equal(anomalyChecks.find((x) => x.id === 'A38').bedHeight, 194);
        const movedChair = anomalyChecks.find((x) => x.id === 'A10');
        assert.ok(
          movedChair.chairPosition,
          'A10 must relocate during the audit'
        );
        assert.equal(movedChair.chairX, movedChair.chairPosition.x);
        assert.equal(movedChair.chairBodyX, movedChair.chairPosition.x);
        assert.equal(movedChair.chairBodyY, movedChair.chairPosition.y - 16);
        assert.equal(anomalyChecks.at(-1).chairSolid, true);
        assert.equal(anomalyChecks.at(-1).bedHeight, 160);
        results.push({
          collisions: props.map((p) => p.id),
          anomalies: anomalyChecks,
        });
      }
      assert.deepEqual(errors, []);
      results.push({ width, height, dpr, depths, errors });
      await page.close();
      console.log('VIEWPORT PASS', width, height, dpr);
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
