const { chromium } = require(
  process.env.LOCALAPPDATA +
    '/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright'
);
const assert = require('node:assert/strict');
(async () => {
  const fs = require('node:fs'),
    http = require('node:http'),
    path = require('node:path');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/qa') {
      res.setHeader('Content-Type', 'text/html');
      return res.end(
        '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/game.css"><div id="app"><div id="game-container"></div></div><script type="module">import {createGame} from "/createGame.js";window.game=createGame(document.querySelector("#game-container"));</script>'
      );
    }
    const base = path.resolve('dist/client'),
      file = path.resolve(base, '.' + url.pathname);
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404);
      return res.end();
    }
    res.setHeader(
      'Content-Type',
      {
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.wav': 'audio/wav',
      }[path.extname(file)] || 'application/octet-stream'
    );
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    for (const [w, h, dpr] of [
      [1280, 800, 1],
      [780, 640, 1],
      [390, 844, 2],
      [360, 640, 2],
      [288, 512, 2],
      [844, 390, 2],
    ]) {
      const mobile = dpr === 2;
      const p = await browser.newPage({
        viewport: { width: w, height: h },
        isMobile: mobile,
        hasTouch: mobile,
        deviceScaleFactor: dpr,
      });
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      p.setDefaultTimeout(60000);
      console.log('Checking', w, h);
      await p.route('**/api/**', (r) =>
        r.fulfill({
          json: {
            challenge: 'daily-v1-' + new Date().toISOString().slice(0, 10),
            enabled: false,
          },
        })
      );
      await p.route('**/favicon.ico', (r) => r.fulfill({ status: 204 }));
      await p.goto('http://127.0.0.1:' + server.address().port + '/qa', {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      await p.waitForFunction(
        () => window.game?.scene?.getScene('BedroomScene')?.inspectionModal
      );
      await p.evaluate(() => {
        const s = window.game.scene.getScene('BedroomScene');
        s.startSessionManifest(s.sessionManager.getManifest());
        s.startMenuOverlay?.setVisible(false);
      });
      await p.addStyleTag({
        content: '.start-menu-backdrop {display:none!important}',
      });
      await p.waitForTimeout(1500);
      await p.screenshot({
        path:
          'docs/screenshots/phase62/restored/controls-' + w + 'x' + h + '.png',
      });
      if (mobile) {
        const pos = await p.evaluate(() => {
          const v = window.game.scene.getScene('BedroomScene').virtualControls;
          return { x: v.baseCenterX, y: v.baseCenterY };
        });
        const cdp = await p.context().newCDPSession(p);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: pos.x, y: pos.y, id: 1 }],
        });
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: pos.x + 28, y: pos.y, id: 1 }],
        });
        await p.waitForTimeout(100);
        const moved = await p.evaluate(() =>
          window.game.scene.getScene('BedroomScene').virtualControls.getState()
        );
        assert(moved.analogX > 0);
        assert(moved.analogX <= 1);
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchEnd',
          touchPoints: [],
        });
        await p.waitForTimeout(100);
        assert.equal(
          await p.evaluate(
            () =>
              window.game.scene
                .getScene('BedroomScene')
                .virtualControls.getState().analogX
          ),
          0
        );
      }
      console.log(w, h, 'controls checked');
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
