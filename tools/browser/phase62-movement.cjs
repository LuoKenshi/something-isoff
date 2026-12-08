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
    args: [],
  });
  try {
    for (const [w, h, dpr] of [[390, 844, 2]]) {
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
      const cdp = await p.context().newCDPSession(p);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const samples = await p.evaluate(async () => {
        const s = window.game.scene.getScene('BedroomScene');
        const costs = [],
          frames = [];
        const original = s.sys.sceneUpdate.bind(s);
        s.sys.sceneUpdate = (...args) => {
          const start = performance.now();
          original(...args);
          costs.push(performance.now() - start);
        };
        let last = performance.now(),
          active = true;
        const frame = (t) => {
          frames.push(t - last);
          last = t;
          if (active) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        s.virtualControls.analogX = 0.7;
        s.virtualControls.analogY = 0.3;
        const directionTimer = setInterval(() => {
          s.virtualControls.analogX *= -1;
          s.virtualControls.analogY *= -1;
        }, 500);
        await new Promise((r) => setTimeout(r, 10000));
        clearInterval(directionTimer);
        active = false;
        s.virtualControls.reset();
        const stats = (a) => {
          a.sort((x, y) => x - y);
          return {
            count: a.length,
            mean: a.reduce((x, y) => x + y, 0) / a.length,
            p50: a[Math.floor(a.length * 0.5)],
            p95: a[Math.floor(a.length * 0.95)],
            over50: a.filter((x) => x > 50).length,
          };
        };
        return {
          sceneUpdateMs: stats(costs),
          frameIntervalMs: stats(frames),
          renderer: (() => {
            const gl = s.game.renderer.gl;
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return ext
              ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
              : 'unavailable';
          })(),
          note: 'Chrome, 4x CPU throttle; not Android hardware',
        };
      });
      fs.writeFileSync(
        'docs/benchmarks/phase62/movement-' +
          (process.argv[2] || 'current') +
          '.json',
        JSON.stringify(samples, null, 2)
      );
      console.log(samples);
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
