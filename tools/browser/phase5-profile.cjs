const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    path.join(
      process.env.LOCALAPPDATA || '',
      'npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright'
    )
);

const ROOT = path.resolve(__dirname, '..', '..');
const DIST_CLIENT = path.join(ROOT, 'dist', 'client');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json; charset=utf-8',
};

function createDistServer() {
  return http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/api/daily') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ challenge: 'daily-v1-2026-12-07' }));
      return;
    }
    if (urlPath === '/api/daily/status') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      res.end(
        JSON.stringify({
          challengeId: 'daily-v1-2026-12-07',
          utcDate: '2026-12-07',
          displayNumber: 7,
          replayEnabled: true,
          lockoutEnforced: false,
          authenticated: true,
          username: 'proep_dev',
          attemptState: 'not_started',
          canContinue: false,
          isExpired: false,
        })
      );
      return;
    }
    if (urlPath === '/api/daily/leaderboard') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ challenge: 'daily-v1-2026-12-07', entries: [] })
      );
      return;
    }
    const rel = urlPath === '/' ? 'splash.html' : urlPath.replace(/^\/+/, '');
    const filePath = path.resolve(DIST_CLIENT, rel);
    if (!filePath.startsWith(DIST_CLIENT) || !fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function measureDistSizes() {
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (!entry.name.endsWith('.map')) {
        files.push({
          path: path.relative(DIST_CLIENT, full).replaceAll('\\', '/'),
          bytes: fs.statSync(full).size,
        });
      }
    }
  }
  walk(DIST_CLIENT);
  const sum = (pred) =>
    files.filter(pred).reduce((total, f) => total + f.bytes, 0);
  return {
    totalRuntimeBytes: sum(() => true),
    splashEntryJsBytes: sum((f) => f.path === 'default.js'),
    gameEntryJsBytes: sum((f) => f.path === 'game.js'),
    deferredEngineJsBytes: sum((f) => f.path === 'createGame.js'),
    deferredInterpreterJsBytes: sum((f) => f.path === 'semanticEvaluator.js'),
    brandingAssetsBytes: sum((f) => f.path.startsWith('branding/')),
    starterAssetsBytes: sum(
      (f) => f.path === 'snoo.png' || f.path.startsWith('assets/')
    ),
    audioAssetsBytes: sum((f) => f.path.startsWith('audio/')),
    files: files.sort((a, b) => b.bytes - a.bytes),
  };
}

async function profilePage(browser, baseUrl, entry, options) {
  const context = await browser.newContext({
    viewport: options.mobile
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);

  if (options.throttle) {
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: Math.floor((1.6 * 1024 * 1024) / 8),
      uploadThroughput: Math.floor((750 * 1024) / 8),
    });
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }

  const measureOnce = async (warm) => {
    const requests = [];
    const onRequest = (req) => requests.push(req.url());
    page.on('request', onRequest);

    const t0 = Date.now();
    await page.goto(`${baseUrl}/${entry}`, { waitUntil: 'domcontentloaded' });

    if (entry === 'splash.html') {
      await page.waitForFunction(() => {
        const img = document.querySelector('.artwork-image');
        const btn = document.getElementById('start-button');
        return (
          img instanceof HTMLImageElement &&
          img.complete &&
          img.naturalWidth > 0 &&
          btn instanceof HTMLButtonElement
        );
      });
      const interactiveMs = Date.now() - t0;
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const paints = performance.getEntriesByType('paint');
        const fcp = paints.find((p) => p.name === 'first-contentful-paint');
        return {
          domInteractiveMs: nav ? Math.round(nav.domInteractive) : null,
          fcpMs: fcp ? Math.round(fcp.startTime) : null,
        };
      });
      page.off('request', onRequest);
      return {
        warm,
        interactiveMs,
        ...metrics,
        requests: requests.map((u) => new URL(u).pathname),
      };
    }

    // Expanded game.html
    await page.waitForFunction(() => {
      const img = document.getElementById('loading-artwork');
      return (
        img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0
      );
    });
    const loadingArtMs = Date.now() - t0;

    await page.waitForSelector('[data-menu-action="today"]', {
      state: 'visible',
      timeout: 30000,
    });
    const menuInteractiveMs = Date.now() - t0;
    const reqsAtMenu = requests.map((u) => new URL(u).pathname);

    // Click Today's Mystery -> wait until menu closes and Phaser canvas is active in prep
    const tMenuClick = Date.now();
    await page.click('[data-menu-action="today"]');
    await page.waitForFunction(
      () => {
        const menu = document.querySelector('.start-menu-backdrop');
        const canvas = document.querySelector('#game-container canvas');
        return (
          menu instanceof HTMLElement &&
          menu.hidden &&
          canvas instanceof HTMLCanvasElement &&
          canvas.width > 0
        );
      },
      { timeout: 60000 }
    );
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        )
    );
    const menuToPrepMs = Date.now() - tMenuClick;

    const perf = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance
        .getEntriesByType('paint')
        .find((p) => p.name === 'first-contentful-paint');
      return {
        domInteractiveMs: nav ? Math.round(nav.domInteractive) : null,
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
      };
    });

    page.off('request', onRequest);
    return {
      warm,
      loadingArtMs,
      menuInteractiveMs,
      menuToPrepMs,
      ...perf,
      requestsBeforeMenu: reqsAtMenu,
      totalRequests: requests.map((u) => new URL(u).pathname),
    };
  };

  const cold = await measureOnce(false);
  const warm = await measureOnce(true);
  await context.close();
  return { cold, warm };
}

(async () => {
  const stage = process.argv[2] || 'before';
  const server = createDistServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  });
  try {
    const result = {
      stage,
      measuredAt: new Date().toISOString(),
      bundle: measureDistSizes(),
      desktop: {
        splash: await profilePage(browser, baseUrl, 'splash.html', {
          mobile: false,
          throttle: false,
        }),
        game: await profilePage(browser, baseUrl, 'game.html', {
          mobile: false,
          throttle: false,
        }),
      },
      mobileSlow: {
        splash: await profilePage(browser, baseUrl, 'splash.html', {
          mobile: true,
          throttle: true,
        }),
        game: await profilePage(browser, baseUrl, 'game.html', {
          mobile: true,
          throttle: true,
        }),
      },
    };
    const outDir = path.join(ROOT, 'docs', 'benchmarks', 'phase5');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, `startup-${stage}.json`);
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
    console.log(
      JSON.stringify(
        {
          stage,
          bundle: {
            totalRuntimeBytes: result.bundle.totalRuntimeBytes,
            splashEntryJsBytes: result.bundle.splashEntryJsBytes,
            gameEntryJsBytes: result.bundle.gameEntryJsBytes,
            deferredEngineJsBytes: result.bundle.deferredEngineJsBytes,
            deferredInterpreterJsBytes:
              result.bundle.deferredInterpreterJsBytes,
            starterAssetsBytes: result.bundle.starterAssetsBytes,
          },
          desktopSplashColdMs: result.desktop.splash.cold.interactiveMs,
          desktopSplashWarmMs: result.desktop.splash.warm.interactiveMs,
          mobileSplashColdMs: result.mobileSlow.splash.cold.interactiveMs,
          mobileSplashWarmMs: result.mobileSlow.splash.warm.interactiveMs,
          desktopGameCold: result.desktop.game.cold,
          desktopGameWarm: result.desktop.game.warm,
          mobileGameCold: result.mobileSlow.game.cold,
          mobileGameWarm: result.mobileSlow.game.warm,
        },
        null,
        2
      )
    );
  } finally {
    await browser.close();
    server.close();
  }
})();
