const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../../tmp/browser/node_modules/playwright'
);
const assert = require('node:assert/strict');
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
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    let calls = 0;
    let fail = true;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/evaluation-policy', (r) =>
      r.fulfill({ json: { enabled: true } })
    );
    await page.route('**/api/evaluate-deduction', (r) => {
      calls++;
      return r.fulfill(
        fail
          ? { status: 503, json: { configured: false } }
          : {
              json: {
                configured: true,
                result: {
                  candidateAnomalyId: 'A10',
                  candidateDeductionId: 'chair:relocates-unobserved',
                  semanticStatus: 'matched',
                  contradiction: false,
                  confidence: 0.95,
                  briefExplanation: '',
                },
              },
            }
      );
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
      const s = window.game.scene.getScene('BedroomScene');
      s.startSessionManifest({
        ...SESSION_STANDARD_THREE,
        transitionDurationSeconds: 0,
      });
      s.sessionManager.finishOrientation();
      s.openReportModal('room');
    });
    await page
      .locator('textarea')
      .fill('It moved to a different corner when I looked away.');
    await page
      .getByRole('button', { name: 'Save report', exact: true })
      .click();
    assert.equal(calls, 0);
    await page.evaluate(() => {
      const s = window.game.scene.getScene('BedroomScene');
      s.sessionManager.submitCurrentReality(s.anomalyEngine);
      s.sessionManager.finishOrientation();
      s.sessionManager.setStableDeclaration(true);
      s.sessionManager.submitCurrentReality(s.anomalyEngine);
      s.sessionManager.finishOrientation();
      s.sessionManager.setStableDeclaration(true);
      s.sessionManager.submitCurrentReality(s.anomalyEngine);
    });
    await page
      .getByRole('button', { name: 'Retry pending reports', exact: true })
      .waitFor();
    assert.equal(calls, 1);
    assert.equal(
      await page.locator('.nl-score-value').textContent(),
      'Evaluation pending'
    );
    assert.equal(
      await page
        .getByRole('button', { name: 'Review Investigation', exact: true })
        .isDisabled(),
      true
    );
    await page.screenshot({
      path: 'docs/screenshots/phase421/ai-pending-mobile.png',
    });
    fail = false;
    await page
      .getByRole('button', { name: 'Retry pending reports', exact: true })
      .click();
    await page.waitForFunction(
      () =>
        !document
          .querySelector('.nl-score-value')
          ?.textContent.includes('pending') &&
        !document
          .querySelector('.nl-score-value')
          ?.textContent.includes('Checking')
    );
    assert.equal(calls, 2);
    assert.equal(
      await page
        .getByRole('button', { name: 'Review Investigation', exact: true })
        .isDisabled(),
      false
    );
    console.log(
      'Mock completed-session failure and retry: passed; zero calls while playing; pending metrics hidden.'
    );
    await page.setViewportSize({ width: 780, height: 640 });
    await page.evaluate(async () => {
      const { SESSION_STANDARD_THREE } =
        await import('/src/client/core/sessionManifests.ts');
      const { createSingleAnomalyScenario } =
        await import('/src/client/core/scenarios.ts');
      const s = window.game.scene.getScene('BedroomScene');
      s.startSessionManifest({
        ...SESSION_STANDARD_THREE,
        realities: [
          {
            index: 0,
            label: 'TV comparison',
            scenario: createSingleAnomalyScenario('A18'),
            durationSeconds: 150,
          },
        ],
      });
      s.stateStore.setState('television', {
        ...s.stateStore.getState('television'),
        isOn: true,
        channel: 'room',
      });
      s.openInspectionForObject('television');
      s.update(0, 50);
    });
    await page.waitForTimeout(150);
    await page.screenshot({ path: 'docs/screenshots/phase421/tv-normal.png' });
    const ordinary = await page.evaluate(
      () => window.game.scene.getScene('BedroomScene').latestOverrides
    );
    assert.equal(ordinary.tvFeedOverride, undefined);
    assert.ok(ordinary.tvRoomSnapshot);
    await page.evaluate(() => {
      const s = window.game.scene.getScene('BedroomScene');
      s.sessionManager.finishOrientation();
      s.openInspectionForObject('television');
      for (let i = 0; i < 70; i++) s.update(0, 50);
    });
    await page.waitForTimeout(150);
    await page.screenshot({
      path: 'docs/screenshots/phase421/tv-missing-furniture.png',
    });
    assert.equal(
      await page.evaluate(
        () =>
          window.game.scene.getScene('BedroomScene').latestOverrides
            .tvFeedOverride
      ),
      'missing-furniture'
    );
    for (const [id, name] of [
      ['A28', 'floating'],
      ['A27', 'changing'],
    ]) {
      await page.evaluate(async (id) => {
        const { createSingleAnomalyScenario } =
          await import('/src/client/core/scenarios.ts');
        const s = window.game.scene.getScene('BedroomScene');
        const { createPracticeSessionManifest } =
          await import('/src/client/core/sessionManifests.ts');
        s.startSessionManifest(
          createPracticeSessionManifest(createSingleAnomalyScenario(id))
        );
        s.stateStore.setState('wardrobe', {
          ...s.stateStore.getState('wardrobe'),
          isOpen: true,
        });
        s.anomalyEngine.notifyObjectAction(
          'wardrobe',
          'primary',
          true,
          true,
          'player'
        );
        s.openInspectionForObject('wardrobe');
        s.update(0, 50);
      }, id);
      assert.equal(
        await page.evaluate(
          () =>
            window.game.scene.getScene('BedroomScene').latestOverrides
              .wardrobeInteriorMode
        ),
        id === 'A28' ? 'floating-clothes' : 'changing'
      );
      await page.waitForTimeout(100);
      await page.screenshot({
        path: `docs/screenshots/phase421/wardrobe-${name}.png`,
      });
    }
    assert.deepEqual(errors, []);
    console.log(
      'Normal/A18 room feed and A27/A28 wardrobe screenshots captured; no page errors.'
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
