# Phase 5 Progress Checkpoints — Something isoff

Branch: `feat/daily-game-completion`

## Completed Batches

- **Baseline Integration (`9e9d5ec`, `b4de4e2`)**:
  - Committed preserved `anomalyEngine.ts` + `anomalyEngine.test.ts` A24/A25 lamp visibility and relative-movement evidence gates.
  - Committed Windows Devvit playtest helper (`dev-local.ps1`), optional sourcemap skip (`vite.config.ts`), and `README.md` run instructions.
- **Batch 1 — Startup Optimization & Spoiler-Free Review (`6fd2b53`)**:
  - Removed unused starter assets (`public/assets/bg.png`, `public/assets/logo.png`, `public/snoo.png`), unused scenes (`Preloader.ts`, `MainMenu.ts`, `Game.ts`, `GameOver.ts`), and superseded `.jpg` duplicates of PNG loading/menu artwork (`-855 KB` total runtime footprint).
  - Preserved original resolution and quality of `sio-start-screen.jpg`, `sio-loading-screen.png`, and `sio-main-menu.png`.
  - Added critical inline CSS and `fetchpriority="high"` image preloads in `splash.html` and `game.html`.
  - Converted `StartMenuOverlay` into a Phaser-free standalone DOM overlay rendered immediately once `sio-loading-screen.png` and `sio-main-menu.png` decode, deferring `createGame.ts`, interpreter warm-up, and audio preloading until menu paint / investigation start.
  - Updated `ResultsModal` "Things you missed" section to display anomaly titles only.
- **Batch 2 — Authoritative Daily Persistence, Replay Verification & Cross-Device Continue**:
  - Moved 22 pure simulation, room, anomaly, scenario, and session modules into `src/shared/game/` (keeping 1-line compatibility re-exports in `src/client/core/`).
  - Created `src/shared/dailyContract.ts` and `src/shared/dailyReplayVerifier.ts` (bounded chronological `RealityActionEvent` replay through shared `AnomalyEngine` + `SessionObjectStateStore` with teleport clamping).
  - Created `src/server/core/redisStore.ts` (`RedisStoreAdapter` + optimistic `WATCH`/`MULTI`/`EXEC` `InMemoryRedisStore`) and `src/server/core/dailyService.ts` (immutable UTC manifest persistence, consecutive-day deduplication, official vs `dev-replay` isolation, concurrent start protection, monotonic revision conflict `409` detection, server-authoritative timers + unpausable 30s finalization + UTC midnight expiry, 90-day retention TTL).
  - Wired `/api/daily/*` endpoints (`status`, `start`, `checkpoint`, `pause`, `submit-reality`, `abandon`, `results`) plus client `DailySessionSync` coordinator and `BedroomScene.ts` trace capture & cross-device reconciliation.
- **Batch 3 — Server-Validated Scoring & Leaderboard UI**:
  - Created `src/server/core/dailyRankings.ts`: idempotent server-verified scoring, Redis sorted-set leaderboard (`daily:board:v1:<challengeId>`, `daily:boardMeta:v1:<challengeId>`), standard competition tie ranking (`1, 1, 3`), top 50 entries plus out-of-range caller rank lookup, no speed tiebreaker.
  - Upgraded `StartMenuOverlay` Leaderboard dialog with real rankings, accuracy, `"You"` highlighting, outside-top-50 rank display, and personal stats strip, plus `ResultsModal` official rank & dev-replay badges.
- **Batch 4 — Reddit-Native Daily Posts, Scheduler & Share to Comments**:
  - Created `src/server/core/dailyPosts.ts`, `src/server/core/dailySettings.ts`, `src/server/routes/scheduler.ts`, updated `src/server/core/post.ts`, `triggers.ts`, `menu.ts`, and `devvit.json`.
  - Implemented idempotent `Something isoff — Daily Mystery #NNN` post creation + single pinned score thread comment with partial-failure recovery, `enableDailyScheduler` / `enforceDailyLockout` settings defaulting to `false` for dev safety, moderator recovery & personal dev-attempt reset actions, `permissions.reddit.asUser: ["SUBMIT_COMMENT"]`, spoiler-free `Share to Comments` preview + server posting (`runAs: 'USER'`), duplicate guard, and `Copy Score` clipboard fallback.
- **Batch 5 — Streaks, Personal Bests & Community Statistics**:
  - Implemented consecutive UTC-day streaks (`currentStreak`, `bestStreak`, `personalBestScore`, `personalBestAccuracy`, `totalCompleted`) and aggregate daily community metrics (`completions`, average score, average accuracy, `perfectScores`) in `dailyRankings.ts`, surfaced in Leaderboard, Results, and spoiler-free shared scorecards.

## Current Work

- **Batch 6**: Multi-viewport Playwright E2E verification + screenshots, final startup & heldout benchmarks, live `r/something_isoff_dev` verification, and Phase 5 architecture/documentation updates.

## Configuration Requirements & Decisions

- `enforceDailyLockout` and `enableDailyScheduler` remain `false` by default in `devvit.json` during development so testing on `r/something_isoff_dev` is never locked out or auto-spamming posts. Enable both cleanly in subreddit app installation settings for public launch.
- Posting via `runAs: 'USER'` in `POST /api/daily/share` gracefully falls back to `Copy Score` when Reddit App user-action permissions are unapproved or denied by the user.
