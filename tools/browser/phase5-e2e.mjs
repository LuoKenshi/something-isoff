import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  dailyChallengeIdFromUtcDate,
  parseCheckpointPayload,
  parsePauseDailyRequest,
  parseStartDailyRequest,
  parseSubmitRealityRequest,
  utcDateFromChallengeId,
} from '../../src/shared/dailyContract.ts';
import { InMemoryRedisStore } from '../../src/server/core/redisStore.ts';
import {
  abandonDailyAttempt,
  checkpointDailyAttempt,
  DailyServiceError,
  ensureDailyManifest,
  getDailyStatus,
  pauseOrResumeDailyAttempt,
  resolveChallengeContext,
  startOrResumeDailyAttempt,
  submitDailyReality,
} from '../../src/server/core/dailyService.ts';
import { readDailyLeaderboard } from '../../src/server/core/dailyRankings.ts';
import {
  ensureDailyMysteryPost,
  getSharePreviewForCaller,
  shareScorecardForCaller,
} from '../../src/server/core/dailyPosts.ts';

const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE ||
    path.join(
      process.env.LOCALAPPDATA || '',
      'npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright'
    )
);

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);
const DIST_CLIENT = path.join(ROOT, 'dist', 'client');
const SHOT_DIR =
  process.env.SIO_SCREENSHOT_DIR ??
  path.join(ROOT, 'docs', 'screenshots', 'phase5');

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

const VIEWPORTS = [
  { name: 'desktop-1280x800', width: 1280, height: 800, mobile: false },
  { name: 'tablet-780x640', width: 780, height: 640, mobile: false },
  { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
  { name: 'mobile-360x640', width: 360, height: 640, mobile: true },
  { name: 'compact-288x512', width: 288, height: 512, mobile: true },
  { name: 'landscape-844x390', width: 844, height: 390, mobile: true },
];

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text.trim()) return undefined;
  return JSON.parse(text);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function sendError(res, err) {
  if (err instanceof DailyServiceError) {
    sendJson(res, err.statusCode, {
      status: 'error',
      code: err.code,
      message: err.message,
      ...(err.latestAttempt !== undefined
        ? { latestAttempt: err.latestAttempt }
        : {}),
    });
    return;
  }
  sendJson(res, 500, {
    status: 'error',
    code: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'Unknown error',
  });
}

async function setupBackedTestServer() {
  const nowMs = Date.now();
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const store = new InMemoryRedisStore(() => Date.now());
  const settings = {
    enforceDailyLockout: true,
    dailyEpochUtc: '2026-12-01',
    developerTestingUsers: [],
  };

  const commentsPosted = [];
  const redditGateway = {
    async submitCustomPost({ title }) {
      return { id: 't3_e2e_daily', title };
    },
    async submitComment({ parentId, text, runAs }) {
      commentsPosted.push({ parentId, text, runAs });
      return {
        id: `t1_e2e_${commentsPosted.length}`,
        permalink: `/r/something_isoff_dev/comments/e2e_daily/_/t1_e2e_${commentsPosted.length}/`,
      };
    },
    async distinguishComment() {
      return;
    },
  };

  await ensureDailyMysteryPost({
    store,
    redditGateway,
    settings,
    creatorType: 'e2e',
    nowMs,
  });

  // Seed 2 prior investigators for authentic leaderboard rows & community overview
  for (const [id, name] of [
    ['t2_seed_1', 'InspectorVesper'],
    ['t2_seed_2', 'NightWatch09'],
  ]) {
    const caller = {
      userId: id,
      username: name,
      isModerator: false,
      postId: 't3_e2e_daily',
    };
    const started = await startOrResumeDailyAttempt({
      store,
      caller,
      settings,
    });
    let cur = started.attempt;
    for (let i = 0; i < 3; i += 1) {
      const sub = await submitDailyReality({
        store,
        caller,
        settings,
        request: {
          attemptId: cur.attemptId,
          revision: cur.revision,
          realityIndex: i,
          timedOut: false,
          realityElapsedSeconds: 6,
          declaredStable: true,
          drafts: [],
          deltaEvents: [],
        },
      });
      if (sub.attempt) cur = sub.attempt;
    }
  }

  let orientationWaiter = null;
  const activeCaller = {
    userId: 't2_e2e_player',
    username: 'Phase5Tester',
    isModerator: false,
    postId: 't3_e2e_daily',
  };

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    const parsedUrl = new URL(rawUrl, 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    try {
      if (pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (pathname === '/api/evaluation-policy') {
        sendJson(res, 200, { enabled: false });
        return;
      }
      if (pathname === '/api/daily' && req.method === 'GET') {
        const ctx = await resolveChallengeContext(
          store,
          activeCaller.postId,
          settings,
          Date.now()
        );
        sendJson(res, 200, {
          challenge: ctx.targetChallengeId,
          todayChallengeId: ctx.todayChallengeId,
          displayNumber: ctx.targetDisplayNumber,
          utcDate: ctx.targetUtcDate,
          isPostExpired: ctx.isPostExpired,
        });
        return;
      }
      if (pathname === '/api/daily/status' && req.method === 'GET') {
        sendJson(
          res,
          200,
          await getDailyStatus({ store, caller: activeCaller, settings })
        );
        return;
      }
      if (pathname === '/api/daily/start' && req.method === 'POST') {
        const body = parseStartDailyRequest(await readJsonBody(req));
        sendJson(
          res,
          200,
          await startOrResumeDailyAttempt({
            store,
            caller: activeCaller,
            settings,
            ...(body?.mode ? { requestedMode: body.mode } : {}),
          })
        );
        return;
      }
      if (pathname === '/api/daily/checkpoint' && req.method === 'POST') {
        const rawBody = await readJsonBody(req);
        const payload = parseCheckpointPayload(rawBody);
        if (!payload) {
          console.error(
            '[E2E] BAD CHECKPOINT:',
            JSON.stringify(rawBody)?.slice(0, 200)
          );
          sendJson(res, 400, {
            code: 'INVALID_CHECKPOINT',
            message: 'Bad payload',
          });
          return;
        }
        const result = await checkpointDailyAttempt({
          store,
          caller: activeCaller,
          settings,
          payload,
        });
        sendJson(res, 200, result);
        if (
          orientationWaiter &&
          payload.state === 'orientation' &&
          payload.currentRealityIndex === orientationWaiter.realityIdx
        ) {
          const resolve = orientationWaiter.resolve;
          orientationWaiter = null;
          setTimeout(resolve, 120);
        }
        return;
      }
      if (pathname === '/api/daily/pause' && req.method === 'POST') {
        const parsed = parsePauseDailyRequest(await readJsonBody(req));
        if (!parsed) {
          sendJson(res, 400, { code: 'INVALID_PAUSE', message: 'Bad pause' });
          return;
        }
        sendJson(
          res,
          200,
          await pauseOrResumeDailyAttempt({
            store,
            caller: activeCaller,
            settings,
            ...parsed,
          })
        );
        return;
      }
      if (pathname === '/api/daily/submit-reality' && req.method === 'POST') {
        const parsed = parseSubmitRealityRequest(await readJsonBody(req));
        if (!parsed) {
          sendJson(res, 400, { code: 'INVALID_SUBMIT', message: 'Bad submit' });
          return;
        }
        sendJson(
          res,
          200,
          await submitDailyReality({
            store,
            caller: activeCaller,
            settings,
            request: parsed,
          })
        );
        return;
      }
      if (pathname === '/api/daily/abandon' && req.method === 'POST') {
        const body = await readJsonBody(req);
        sendJson(
          res,
          200,
          await abandonDailyAttempt({
            store,
            caller: activeCaller,
            settings,
            attemptId: String(body?.attemptId || ''),
          })
        );
        return;
      }
      if (pathname === '/api/daily/results' && req.method === 'GET') {
        const st = await getDailyStatus({
          store,
          caller: activeCaller,
          settings,
        });
        sendJson(res, 200, {
          challengeId: st.targetChallengeId,
          displayNumber: st.targetDisplayNumber,
          summary: st.completedSummary,
          mode: st.completedAttemptMode,
          rank: st.completedRank,
          totalParticipants: st.completedTotalParticipants,
          personalStats: st.personalStats,
          communityStats: st.communityStats,
        });
        return;
      }
      if (pathname === '/api/daily/leaderboard' && req.method === 'GET') {
        const ctx = await resolveChallengeContext(
          store,
          activeCaller.postId,
          settings,
          Date.now()
        );
        const cid = ctx.targetChallengeId;
        const board = await readDailyLeaderboard({
          store,
          challengeId: cid,
          displayNumber: ctx.targetDisplayNumber,
          callerUserId: activeCaller.userId,
        });
        sendJson(res, 200, {
          ...board,
          utcDate: utcDateFromChallengeId(cid) || todayUtc,
        });
        return;
      }
      if (pathname === '/api/daily/share-preview' && req.method === 'GET') {
        sendJson(
          res,
          200,
          await getSharePreviewForCaller({
            store,
            caller: activeCaller,
            settings,
          })
        );
        return;
      }
      if (pathname === '/api/daily/share' && req.method === 'POST') {
        sendJson(
          res,
          200,
          await shareScorecardForCaller({
            store,
            caller: activeCaller,
            settings,
            redditGateway,
          })
        );
        return;
      }
    } catch (err) {
      sendError(res, err);
      return;
    }

    const rel = pathname === '/' ? 'splash.html' : pathname.replace(/^\/+/, '');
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

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    commentsPosted,
    todayChallengeId: dailyChallengeIdFromUtcDate(todayUtc),
    waitForOrientation(realityIdx) {
      return new Promise((resolve, reject) => {
        orientationWaiter = { realityIdx, resolve };
        setTimeout(() => {
          if (orientationWaiter?.realityIdx === realityIdx) {
            orientationWaiter = null;
            reject(
              new Error(
                `Timed out waiting for Reality ${realityIdx + 1} orientation checkpoint`
              )
            );
          }
        }, 25000);
      });
    },
  };
}

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `${label} horizontal overflow: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`
  );
}

(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const env = await setupBackedTestServer();
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_PATH ||
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });

  const errors = [];
  try {
    // 1. Multi-viewport layout checks on splash.html, game menu, Leaderboard, and gameplay HUD
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: vp.mobile,
        isMobile: vp.mobile,
      });
      const page = await ctx.newPage();
      page.on('pageerror', (e) =>
        errors.push(`[${vp.name}] pageerror: ${e.message}`)
      );
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          errors.push(`[${vp.name}] console.error: ${msg.text()}`);
        }
      });

      await page.goto(`${env.baseUrl}/splash.html`, {
        waitUntil: 'networkidle',
      });
      await page
        .locator('#start-button')
        .waitFor({ state: 'visible', timeout: 8000 });
      await assertNoHorizontalOverflow(page, `${vp.name}:splash`);
      if (vp.name === 'desktop-1280x800' || vp.name === 'mobile-390x844') {
        await page.screenshot({
          path: path.join(SHOT_DIR, `splash-${vp.name}.png`),
        });
      }

      await page.goto(`${env.baseUrl}/game.html`, { waitUntil: 'networkidle' });
      await page
        .locator('[data-menu-action="today"]')
        .waitFor({ state: 'visible', timeout: 10000 });
      await assertNoHorizontalOverflow(page, `${vp.name}:menu`);

      // Open Leaderboard on every viewport to verify responsive grid & no overflow down to 288px
      await page.locator('[data-menu-action="leaderboard"]').click();
      await page
        .locator('.sio-leaderboard-list')
        .waitFor({ state: 'visible', timeout: 8000 });
      await assertNoHorizontalOverflow(page, `${vp.name}:leaderboard`);
      if (vp.name === 'desktop-1280x800' || vp.name === 'compact-288x512') {
        await page.screenshot({
          path: path.join(SHOT_DIR, `leaderboard-${vp.name}.png`),
        });
      }
      await page.getByRole('button', { name: 'Back' }).click();

      await ctx.close();
    }

    // 2. Full Desktop E2E Playtest: Start -> Begin -> Move/Inspect -> Reload Continue -> Complete 3 Realities -> Review -> Share
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await desktopCtx.newPage();
    page.on('pageerror', (e) => errors.push(`[e2e] pageerror: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error')
        errors.push(`[e2e] console.error: ${msg.text()}`);
    });

    await page.goto(`${env.baseUrl}/game.html`, { waitUntil: 'networkidle' });
    await page
      .locator('[data-menu-action="today"]')
      .waitFor({ state: 'visible' });
    await page.screenshot({
      path: path.join(SHOT_DIR, 'menu-desktop-1280x800.png'),
    });

    // Start official daily investigation -> Preparation phase
    await page.locator('[data-menu-action="today"]').click();
    await page
      .locator('.start-menu-backdrop')
      .waitFor({ state: 'hidden', timeout: 15000 });
    await page.waitForTimeout(400);
    await page.screenshot({
      path: path.join(SHOT_DIR, 'prep-desktop-1280x800.png'),
    });

    // Click HUD "Begin" button on Phaser canvas (x=758, y=762 at 1280x800) -> enter Reality 1 Investigating
    await page.mouse.click(758, 762);
    await page.waitForTimeout(500);

    // Move slightly and click Menu at (1078, 36) to open Pause Menu + trigger server checkpoint cleanly
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(350);
    await page.keyboard.up('KeyD');
    await page.mouse.click(1078, 36);
    await page
      .locator('.pause-panel')
      .waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(450);

    // Reload browser page cleanly (simulating cross-device / new WebView launch)
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('[data-menu-action="today"].daily-continue').waitFor({
      state: 'visible',
      timeout: 10000,
    });
    const primaryLabelAfterReload = await page
      .locator('[data-menu-action="today"]')
      .getAttribute('aria-label');
    assert.equal(primaryLabelAfterReload, 'Continue');
    await page.screenshot({
      path: path.join(SHOT_DIR, 'menu-continue-1280x800.png'),
    });

    // Click Continue -> resumes Reality 1 right where left off (Paused menu)
    await page.locator('[data-menu-action="today"]').click();
    await page
      .getByRole('button', { name: 'Resume' })
      .waitFor({ state: 'visible', timeout: 15000 });
    await page.getByRole('button', { name: 'Resume' }).click();
    await page
      .locator('.pause-panel')
      .waitFor({ state: 'hidden', timeout: 5000 });

    // Finish all 3 realities cleanly via UI (Menu -> Reports -> Nothing seems out of place -> Submit reality -> confirm -> Finish now)
    for (let realityIdx = 0; realityIdx < 3; realityIdx += 1) {
      if (realityIdx > 0) {
        await readyNext;
        await page.waitForTimeout(200);
        await page.mouse.click(758, 762); // Begin next reality
        await page.waitForTimeout(450);
      }
      await page.mouse.click(1078, 36);
      await page
        .getByRole('button', { name: 'Reports', exact: true })
        .waitFor({ state: 'visible', timeout: 5000 });
      await page.getByRole('button', { name: 'Reports', exact: true }).click();
      await page
        .getByRole('button', {
          name: 'Nothing seems out of place',
          exact: true,
        })
        .click();
      await page
        .getByRole('button', { name: 'Submit reality', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Submit reality', exact: true })
        .click();
      await page
        .getByRole('button', { name: 'Finish now', exact: true })
        .waitFor({ state: 'visible', timeout: 5000 });
      var readyNext =
        realityIdx < 2
          ? env.waitForOrientation(realityIdx + 1)
          : Promise.resolve();
      await page
        .getByRole('button', { name: 'Finish now', exact: true })
        .click();
    }

    // Wait for authoritative Results modal
    await page
      .locator('.nl-results-panel')
      .waitFor({ state: 'visible', timeout: 12000 });
    await page
      .locator('.sio-results-badge--official')
      .waitFor({ state: 'visible', timeout: 6000 });
    const resultsText = await page.locator('.nl-results-panel').innerText();
    assert.match(resultsText, /Daily Mystery #\d{3}/);
    assert.match(resultsText, /Official Rank #\d+ of 3/);
    assert.match(resultsText, /Streak: 1 day/);
    assert.match(resultsText, /Community: 3 completed/);
    await page.screenshot({
      path: path.join(SHOT_DIR, 'results-summary-1280x800.png'),
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `${vp.name}:results`);
      await page.screenshot({
        path: path.join(SHOT_DIR, `results-summary-${vp.name}.png`),
      });
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Click Share to Comments -> verify spoiler-free scorecard preview -> post comment
    await page.getByRole('button', { name: 'Share to Comments' }).click();
    await page
      .locator('.sio-share-preview-text')
      .waitFor({ state: 'visible', timeout: 6000 });
    const scorecardPreview = await page
      .locator('.sio-share-preview-text')
      .innerText();
    assert.match(scorecardPreview, /^Something isoff — Daily Mystery #\d{3}/);
    assert.doesNotMatch(scorecardPreview, /A0\d|Mirror|Wardrobe|Clock/i);
    await page.screenshot({
      path: path.join(SHOT_DIR, 'share-preview-1280x800.png'),
    });

    await page.getByRole('button', { name: 'Post to Score Thread' }).click();
    await page
      .locator('.sio-share-feedback')
      .waitFor({ state: 'visible', timeout: 6000 });
    assert.equal(env.commentsPosted.length, 2); // 1 pinned APP comment + 1 USER scorecard share

    // Review Investigation -> verify spoiler-free Things you missed (titles only, no explanation child)
    await page.getByRole('button', { name: 'Review Investigation' }).click();
    await page
      .locator('.nl-missed-title')
      .first()
      .waitFor({ state: 'visible', timeout: 6000 })
      .catch(() => undefined);
    const missedExplanationCount = await page
      .locator('.nl-missed-card .nl-card-explanation')
      .count();
    assert.equal(missedExplanationCount, 0);
    await page.screenshot({
      path: path.join(SHOT_DIR, 'results-review-1280x800.png'),
    });

    // Return to Main Menu -> verify strict lockout CTA + notice banner + Leaderboard (You)
    await page.getByRole('button', { name: 'Main Menu' }).click();
    await page
      .locator('[data-menu-action="today"]')
      .waitFor({ state: 'visible', timeout: 8000 });
    await page
      .locator('.sio-home-notice')
      .waitFor({ state: 'visible', timeout: 8000 });
    const lockoutText = await page.locator('.sio-home-notice').innerText();
    assert.match(lockoutText, /Next mystery arrives at 00:00 UTC/);
    await page.screenshot({
      path: path.join(SHOT_DIR, 'menu-locked-1280x800.png'),
    });

    await page.locator('[data-menu-action="leaderboard"]').click();
    await page
      .locator('.sio-leaderboard-row--self')
      .waitFor({ state: 'visible', timeout: 6000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, 'leaderboard-after-run-1280x800.png'),
    });

    await desktopCtx.close();

    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify(
        {
          ok: true,
          viewportsChecked: VIEWPORTS.map((v) => v.name),
          userCommentsPosted: env.commentsPosted.length - 1,
          screenshotsDir: SHOT_DIR,
        },
        null,
        2
      )
    );
  } finally {
    await browser.close();
    env.server.close();
  }
})();
