# Phase 5 Development Handover Checkpoint — Something isoff

**Timestamp**: 2026-12-07T11:10:00+01:00  
**Workspace**: `C:\dev\Something isoff` (never use the outdated OneDrive template directory)  
**Git Branch**: `feat/daily-game-completion`  
**Latest Pushed Commit (prior to upcoming Batch 6 commit)**: `1583930` (`feat(phase5): authoritative daily backend, server replay, leaderboards, Reddit posts & streaks`)  
**Previous Interpreter Baseline Commit**: `392f9e2` on `fix/deep-semantic-interpreter` (merged/integrated into `feat/daily-game-completion`)

---

## 1. Original Phase 5 Objectives and Requirements

Phase 5 ("Daily Game Completion, Reddit Integration and Final Optimisation") completes **Something isoff** (`something-isoff`) for the Reddit Game of the Day Hackathon 2026 without adding new rooms, new anomalies, or unrequested gameplay mechanics:

1. **Preserve Core Game Integrity**: Keep all 48 anomalies (`A01`–`A48`), Compromise/WordNet/SymSpell natural-language interpreter, `score-v2` weights, external AI disabled by default, original artwork (`sio-start-screen.jpg`, `sio-loading-screen.png`, `sio-main-menu.png`), orange/white button palette (`#ff8213` / `#ffffff`), Space/joystick controls, simplified HUD, anomaly-free tutorial, portrait pause menu, and existing camera controls.
2. **Loading & Performance Optimization**: Eliminate slow inline launch and Start -> Main Menu delays via progressive startup without degrading/blurring original artwork, removing genuinely unused starter assets, and benchmarking before/after cold and warm loads on desktop and throttled mobile.
3. **Spoiler-Free Investigation Review**: Strip descriptions/hints from **Things you missed** (display official anomaly titles only) and ensure incorrect submitted-report explanations never leak separate undiscovered anomalies.
4. **Authoritative Devvit Redis Daily Challenge**: UTC-midnight (`00:00 UTC`) daily identity, 3 identical deterministic realities per day/installation, consecutive-day anomaly deduplication, cross-device **Continue**, server-authoritative timers (unlimited preparation, 120s investigating, 30s unpausable finalization), offline/reload delta deduction, monotonic revision conflict protection, repeatable dev testing (`enforceDailyLockout: false` default), and live strict lockout (`enforceDailyLockout: true`).
5. **Server-Validated Scoring & Subreddit Leaderboard**: Replay event trace through shared `AnomalyEngine` + `SessionObjectStateStore` + `score-v2` on the server; store installation-scoped sorted-set rankings (Top 50, competition ties `1, 1, 3`, out-of-range caller lookup, no speed tiebreaker) and display Leaderboard UI + official rank vs dev-replay badges.
6. **Reddit-Native Daily Posts & Community Features**: Scheduled + moderator-recoverable `Something isoff — Daily Mystery #NNN` custom posts (`enableDailyScheduler: false` default), pinned score-sharing thread comment, explicit user-confirmed spoiler-free **Share to Comments** (`runAs: 'USER'` with `SUBMIT_COMMENT`) + `Copy Score` fallback, duplicate-share guard, personal dev-attempt reset menu action, consecutive UTC streaks, personal bests, and daily community statistics.
7. **Verification, Live Subreddit Testing & Documentation**: Full `tsc`, ESLint, Node unit tests, multi-viewport Playwright E2E + visual screenshot review, heldout/scene regression verification, live `r/something_isoff_dev` CLI upload/install check, and updated architecture/README docs.

---

## 2. Git State & Completed Implementation Batches

Recent commit history on `feat/daily-game-completion`:

- `9e9d5ec` — Committed preserved `anomalyEngine.ts` + `anomalyEngine.test.ts` A24/A25 lamp visibility and relative-movement evidence gates.
- `b4de4e2` — Committed `dev-local.ps1`, optional sourcemap skip (`SIO_SKIP_CLIENT_MAPS=1` in `vite.config.ts`), and `README.md` setup instructions.
- `6fd2b53` — **Batch 1**: Progressive startup optimization & title-only missed anomalies (`ResultsModal`).
- `1583930` — **Batches 2–5**: Extracted 22 pure shared simulation modules into `src/shared/game/`, implemented `dailyContract.ts`, `dailyReplayVerifier.ts`, `redisStore.ts`, `dailyService.ts`, `dailyRankings.ts`, `dailyPosts.ts`, `dailySettings.ts`, server routes (`api.ts`, `menu.ts`, `scheduler.ts`, `triggers.ts`), `devvit.json` config, client `daily.ts` + `dailySessionSync.ts`, updated `StartMenuOverlay`, `ResultsModal`, `BedroomScene.ts`, `game.ts`, `game.css`, and unit tests.
- **Uncommitted Local Batch 6 Work (validated by build, `tsc`, ESLint, 133 unit tests, Playwright E2E, and startup profile — ready to commit cleanly)**:
  - `src/client/scenes/BedroomScene.ts` — Fixed `startSessionManifest` clearing `dailySync` active session when loading official `standard` manifests (`if (manifest.mode !== 'standard')`) and added `void this.flushDailyToServer(true)` inside `onTransitionCompleted` so entering Reality 2/3 `orientation` immediately checkpoints to server.
  - `src/client/services/dailySessionSync.ts` — Removed `'reality_transition'` from `toSyncState` (avoiding mid-fade state/index skew) and fixed `handleServerCheckpointResponse` to compare `updated.currentRealityIndex` against `prevServerReality`.
  - `src/client/ui/resultsModal.ts` — Auto-scrolls `.sio-share-preview` / `.sio-share-feedback` into view on render when toggled inside `.nl-results-body`.
  - `src/client/game.css` — Tightened `.sio-leaderboard-row` column widths/padding under `@media (max-width: 420px)` so compact `288x512` viewports display player names cleanly without excessive truncation.
  - `tools/browser/phase5-profile.cjs` — Updated mock `/api/daily/leaderboard` payload for startup profiling (`docs/benchmarks/phase5/startup-final.json`).
  - `tools/browser/phase5-e2e.mjs` — Backed full-lifecycle Playwright E2E harness (wired directly to real `InMemoryRedisStore`, `dailyService`, `dailyRankings`, and `dailyPosts`) testing all 6 viewports + desktop Continue across page reload + 3-reality finish + Leaderboard + Share preview/post + spoiler-free Missed review + strict lockout.
  - `docs/benchmarks/phase5/startup-final.json` and `docs/screenshots/phase5/*.png` — Measured final startup metrics and 12 verified E2E screenshots.

---

## 3. Verification Status Classification

### A. Fully Implemented AND Verified (Unit + Static + Browser E2E + Visual Inspection)
- **Progressive Startup & Asset Optimization (`6fd2b53` + final build)**:
  - Unused starter assets removed (`public/assets/bg.png`, `public/assets/logo.png`, `public/snoo.png`, duplicate `.jpg` menu/loading copies, unused starter scenes). Original `sio-start-screen.jpg`, `sio-loading-screen.png`, and `sio-main-menu.png` remain byte-identical.
  - Inline `splash.html` runs ~9.3 KB JS (`default.js`) + launch image preload without Phaser/engine/interpreter/audio.
  - `game.html` shows branded loading overlay + DOM `StartMenuOverlay` (`game.js`, 28.3 KB) immediately before lazy-loading `createGame.js` (`2.10 MB`), interpreter warm-up, and Web Audio.
  - Verified by `phase5-profile.cjs` (`startup-before.json` vs `startup-final.json`, Section 7 below).
- **Spoiler-Free Review**:
  - `ResultsModal` "Things you missed" renders `.nl-missed-title` only (`0` `.nl-card-explanation` elements). Verified visually in `docs/screenshots/phase5/results-review-1280x800.png` and asserted in `phase5-e2e.mjs`.
  - Stable/wrong-report explanations do not expose separate undiscovered anomalies.
- **Authoritative Redis Daily Sessions, Replay Verification & Continue**:
  - Shared `src/shared/game/` (22 pure modules), `src/shared/dailyContract.ts`, `src/shared/dailyReplayVerifier.ts`.
  - Server-authoritative UTC daily manifests, consecutive-day anomaly dedup, official vs `dev-replay` isolation, concurrent start guard, monotonic revision `409`, pause state persistence, unpaused timer deduction, unpausable 30s finalization, UTC midnight expiry (`410`), historical post rejection, 90-day retention TTL.
  - Verified by `src/client/core/dailyReplayVerifier.test.ts` (3 tests), `src/server/core/dailyService.test.ts` (5 tests), and end-to-end Playwright reload/Continue + 3-reality completion in `phase5-e2e.mjs`.
- **Leaderboard, Streaks, Personal Bests & Community Stats**:
  - Sorted-set ZSET (`daily:board:v1:<challengeId>`) + metadata hash (`daily:boardMeta:v1:<challengeId>`), standard competition tie ranking (`1, 1, 3`), top 50 + out-of-range caller lookup, no speed tiebreaker.
  - Consecutive UTC-day streak logic and community aggregates in `dailyRankings.ts`.
  - Verified by unit tests, compact `288x512` and desktop `1280x800` screenshots, and E2E flow.
- **Reddit Post / Pinned Thread / Share Scorecard Logic (Unit + E2E Gateway Verified)**:
  - `dailyPosts.ts`, `scheduler.ts`, `menu.ts`, `triggers.ts`, `devvit.json`.
  - Verified by `src/server/core/dailyPosts.test.ts` (2 tests) and E2E mock gateway (`1` pinned APP comment + `1` USER comment post with preview and duplicate guard).

### B. Implemented, NOT Yet Live-Verified Against Real `r/something_isoff_dev`
- Real Devvit Redis runtime behavior under `npx devvit upload` / `devvit playtest` against `r/something_isoff_dev`.
- Live Reddit `submitCustomPost`, moderator menu actions (`Create / Recover Daily Mystery`, `Reset My Dev Test Attempt`), pinned comment distinguishing, and live `runAs: 'USER'` `SUBMIT_COMMENT` flow inside actual Reddit Desktop / Mobile WebViews.
- `devvit.json` production setting flips (`enforceDailyLockout: true`, `enableDailyScheduler: true`) — intentionally left `false` by default for safe development.

### C. Partially Implemented / Remaining Documentation & Polish
- `README.md` has Windows Devvit playtest instructions, **needs Phase 5 Daily Mystery guide** (Redis architecture summary, moderator actions, app settings flags, live testing walkthrough).
- `docs/PHASE_5_ARCHITECTURE.md` **has not yet been created**.
- `docs/PHASE_5_PROGRESS.md` **needs final Batch 6 completion update** once remaining benchmarks & live Devvit upload/checks finish.
- **Not yet re-run in Phase 5**: `tools/evaluation/benchmark-scenes.mjs` and `tools/browser/refinement-performance.cjs` (or `tools/evaluation/heldout-v3.mjs` read-only regression check).

---

## 4. Exact Current Task & Modified Files

- **Current Task**: Completing **Batch 6** — specifically:
  1. Commit and push already-verified Batch 6 client/E2E/benchmark work cleanly.
  2. Run regression checks (`tools/evaluation/benchmark-scenes.mjs`, read-only heldout check).
  3. Attempt live Devvit CLI verification (`npx devvit whoami`, `npx devvit upload` / `devvit install something_isoff_dev`, checking port `5678` free and never running `devvit publish`).
  4. Write `docs/PHASE_5_ARCHITECTURE.md` and update `README.md` + `docs/PHASE_5_PROGRESS.md` (and `PHASE_5_HANDOVER.md`).
  5. Re-run all verification gates (`prettier` check on touched files, `tsc --build`, `eslint`, `npm run test:unit`, `npm run build`, `phase5-e2e.mjs`) after the last edit and push.
- **Files Modified / Untracked in Working Tree Right Now**:
  - Modified: `src/client/game.css`, `src/client/scenes/BedroomScene.ts`, `src/client/services/dailySessionSync.ts`, `src/client/ui/resultsModal.ts`, `tools/browser/phase5-profile.cjs`
  - Untracked: `tools/browser/phase5-e2e.mjs`, `docs/benchmarks/phase5/startup-final.json`, `docs/screenshots/phase5/*`, `PHASE_5_HANDOVER.md`

---

## 5. Key Architectural Decisions & Reasoning

1. **Zero `as Type` Casts (`AGENTS.md`)**: Every request/Redis/Phaser boundary uses type guards (`parseStartDailyRequest`, `parseCheckpointPayload`, `parsePauseDailyRequest`, `parseSubmitRealityRequest`, `isT3`, runtime object guards) instead of TypeScript type casts.
2. **Shared Pure Simulation (`src/shared/game/`)**: Moved 22 engine/room/session modules out of `src/client/core/` with 1-line client compatibility re-exports so Node serverless endpoints run the exact same `AnomalyEngine`, `SessionObjectStateStore`, `generateDailySessionManifest`, and `evaluateRealitySubmission` without DOM/Phaser imports.
3. **Transition Checkpointing Guard**: Excluded `'reality_transition'` from `toSyncState` in `dailySessionSync.ts` and triggered `flushDailyToServer(true)` in `BedroomScene.onTransitionCompleted` so clients never push transitional reality indices over the wire, and Phase 5 E2E reliably waits on Reality 2/3 `'orientation'`.
4. **Dev Safety Defaults in `devvit.json`**: `enforceDailyLockout: false`, `enableDailyScheduler: false`, `dailyEpochUtc: "2026-12-01"`, `developerTestingUsers: ""`. Prevents accidental live auto-posts or locking out `r/something_isoff_dev` testers prior to production launch.
5. **Conservative `runAs: 'USER'` Sharing**: `POST /api/daily/share` explicitly requires user confirmation after previewing spoiler-free text, posts as a reply to the daily pinned score thread comment, guards duplicates via NX key, and always returns structured scorecard text so client falls back to `Copy Score` if Reddit rejects `SUBMIT_COMMENT`.
6. **Optimistic Redis Concurrency**: Server mutations use `runWatchedTransaction` (abstracted over Devvit `redis.watch` and `InMemoryRedisStore`) with monotonic `revision` checking and `409 Conflict` returning `latestAttempt` for seamless client reconciliation.

---

## 6. Redis Schema & API Contracts

### Devvit Redis Keyspace (all daily keys expire after `DAILY_RETENTION_SECONDS = 90 days` except lifetime user stats as configured)
| Key Pattern | Type | Purpose |
|---|---|---|
| `daily:manifest:v1:<challengeId>` | JSON string | Immutable UTC daily 3-reality `SessionManifest` + metadata + active anomaly IDs (`<challengeId> = YYYY-MM-DD`). |
| `daily:official:v1:<challengeId>:<userId>` | JSON string | Official `StoredAttemptRecord` (rev, timers, pause state, drafts, locked results, completed summary). |
| `daily:devAttempt:v1:<challengeId>:<userId>` | JSON string | Isolated `dev-replay` attempt record when `enforceDailyLockout: false` or developer allowlisted. |
| `daily:trace:v1:<attemptId>` | JSON string | Server-stored chronological `RealityActionEvent[]` trace per reality for deterministic verification. |
| `daily:board:v1:<challengeId>` | ZSET | Official daily leaderboard (`score` -> `userId`), installation-scoped Top 50 + caller rank lookup. |
| `daily:boardMeta:v1:<challengeId>` | Hash | Per-user board display metadata (`username`, `score`, `accuracyPercent`, `correctDiscoveries`, `completedAtMs`). |
| `daily:community:v1:<challengeId>` | JSON / Hash | Aggregate community metrics (`completions`, `totalScore`, `totalAccuracy`, `perfectScores`). |
| `daily:userStats:v1:<userId>` | JSON string | Lifetime `DailyPersonalStats` (`currentStreak`, `bestStreak`, `personalBestScore`, `personalBestAccuracy`, `totalCompleted`, `lastCompletedUtcDate`). |
| `daily:finalizedGuard:v1:<challengeId>:<userId>` | String (NX) | Idempotency guard preventing double-counting official completion metrics. |
| `daily:post:v1:<challengeId>` | JSON string | Created Reddit post ID (`t3_...`), `pinnedCommentId` (`t1_...`), `displayNumber`, `creatorType`. |
| `daily:postLock:v1:<challengeId>` | String (NX) | Mutex preventing concurrent duplicate daily post creation. |
| `daily:postById:v1:<postId>` | JSON string | Reverse map `t3_... -> { challengeId, utcDate, displayNumber }` so older daily posts detect UTC expiry. |
| `daily:shared:v1:<challengeId>:<userId>` | String (NX) | Prevents duplicate user scorecard comments per daily challenge. |

### Server HTTP Routes
- **Public Game API (`/api/*` in `src/server/routes/api.ts`)**:
  - `GET /api/daily` — Active post challenge identity & expiry info.
  - `GET /api/daily/status` — Lockout status, active attempt summary, completed summary/rank, personal & community stats.
  - `POST /api/daily/start` — Start/resume official or `dev-replay` attempt (`{ mode? }`).
  - `POST /api/daily/checkpoint` — Sync timers, pause state, drafts, room objects, and incremental `RealityActionEvent[]` (`409` on stale revision, `410` on UTC rollover).
  - `POST /api/daily/pause` — Explicit menu pause/resume mutation (`{ attemptId, revision, paused, pausedReason }`).
  - `POST /api/daily/submit-reality` — Server-side replay verification + `score-v2` reality lock + session completion + leaderboard update.
  - `POST /api/daily/abandon` — Abandon in-progress attempt cleanly.
  - `GET /api/daily/results` — Authoritative completed summary + rank + personal/community stats.
  - `GET /api/daily/leaderboard` — Top 50 installation rankings + caller out-of-range rank + personal/community stats.
  - `GET /api/daily/share-preview` — Spoiler-free formatted scorecard + duplicate share check.
  - `POST /api/daily/share` — Posts reply to pinned score comment via `runAs: 'USER'` (`SUBMIT_COMMENT`).
  - Existing: `GET /api/evaluation-policy`, `POST /api/evaluate-completed`, starter `/api/init|increment|decrement`.
- **Internal Devvit Endpoints (`/internal/*` in `devvit.json`)**:
  - `POST /internal/menu/post-create` — Moderator action: Create / Recover Daily Mystery post.
  - `POST /internal/menu/reset-test-attempt` — Moderator/dev action: Reset caller's own attempt for today.
  - `POST /internal/menu/example-form`, `POST /internal/form/example-submit` — Form handlers.
  - `POST /internal/scheduler/daily-post` — Cron `0 0 * * *` idempotent daily post task (no-op unless `enableDailyScheduler: true`).
  - `POST /internal/triggers/on-app-install` — App install trigger initializing today's Daily Mystery post safely if missing.

---

## 7. Known Issues, Blockers & Performance Measurements

- **Startup Benchmark (`node tools/browser/phase5-profile.cjs`, `startup-before.json` -> `startup-final.json`)**:
  - **Total Runtime Size**: `7,242,934 B` -> `6,424,923 B` (`-818,011 B`, starter assets `437,439 B -> 0 B`).
  - **Splash JS / Initial Game JS**: `splashEntryJs` `9,359 B`; `gameEntryJs` `28,262 B` (lightweight menu); deferred `createGame.js` `2,100,187 B`; `0` audio files fetched before gameplay.
  - **Desktop Cold (`menuInteractiveMs`)**: `1759 ms` -> `437 ms` (`-75.2%`); **Desktop Warm**: `685 ms` -> `204 ms` (`-70.2%`).
  - **Throttled Mobile (3G + 4x CPU) Cold (`menuInteractiveMs`)**: `27,514 ms` -> `15,982 ms` (`-41.9%`); **Mobile Warm**: `2,965 ms` -> `458 ms` (`-84.6%`).
  - *(Note: `mobileGameCold.menuToPrepMs` increased `906 ms -> 12,973 ms` intentionally because `createGame.js` WAS moved out of initial startup into background/Today's Mystery progression so the menu appears 11.5s faster cold and ~2.5s faster warm.)*
- **Pre-existing Legacy Prettier Warnings**: 50 untouched pre-Phase-5 files fail global `prettier --check "src/**/*.{ts,tsx,css,html}"` (e.g., `semanticEvaluator.ts`, `roomRenderer.ts`). **Do not blindly reformat unrelated legacy files**; run Prettier specifically on files touched in Phase 5.
- **Headless SwiftShader Speed in E2E**: Software WebGL renders ~2–5 fps under Playwright load, so `phase5-e2e.mjs` `waitForOrientation` uses a `25,000ms` timeout for the 1.1s `reality_transition` (`dt` capped at `0.05s/frame`, requiring `22` frames). This is test-environment WebGL throttling, not a product bug.
- **Live Reddit Verification Environment**: Not yet executed against `r/something_isoff_dev` in this session; check `npx devvit whoami` and network connectivity on port `5678` (use `dev-local.ps1` env settings: `NODE_OPTIONS='--dns-result-order=ipv4first'`, `SIO_SKIP_CLIENT_MAPS='1'`). Never run `devvit publish`.

---

## 8. Completed & Remaining Tests

### Already Completed (after latest code edits to `resultsModal.ts` & `game.css`)
- `npm.cmd run test:types` (`tsc --build`): **PASS** (0 errors).
- `npx.cmd eslint "src/**/*.{ts,tsx}"`: **PASS** (0 errors/warnings).
- `npm.cmd run test:unit`: **133 / 133 PASS across 26 suites** (`29.6s`), including:
  - `dailyReplayVerifier.test.ts` (3/3)
  - `dailyService.test.ts` (5/5)
  - `dailyPosts.test.ts` (2/2)
  - All anomaly engine (`A01`–`A48`), interpreter (`Phase 4.1`, `Phase 4.2`), camera/depth/physics/generation (`1,000+` seeds) suites.
- `$env:SIO_SKIP_CLIENT_MAPS='1'; npm.cmd run build`: **PASS** (`2396ms`).
- `node --experimental-strip-types --no-warnings=ExperimentalWarning tools/browser/phase5-e2e.mjs`: **PASS** (`ok: true`, all 6 viewports verified, reload Continue, 3 realities submitted, Leaderboard, Share preview+comment, strict lockout, 0 console/page errors).
- `node tools/browser/phase5-profile.cjs final`: **PASS** (generated `docs/benchmarks/phase5/startup-final.json`).
- Visual screenshot verification via `read_file` on `splash-mobile-390x844.png`, `menu-continue-1280x800.png`, `menu-locked-1280x800.png`, `results-summary-1280x800.png`, `share-preview-1280x800.png`, `results-review-1280x800.png`, `leaderboard-after-run-1280x800.png`, `leaderboard-compact-288x512.png`.

### Still To Run
1. `node tools/evaluation/benchmark-scenes.mjs` and read-only check against `tools/evaluation/heldout-v3.mjs` / `tools/browser/refinement-performance.cjs` (remember `AGENTS.md`: never tune to `heldout-v3.mjs`).
2. `npx.cmd devvit whoami` -> `npx.cmd devvit upload` and `npx.cmd devvit install something_isoff_dev` (DO NOT run `devvit publish`).
3. Final post-doc-edit pass of `prettier --check <phase5-files>`, `npm.cmd run test:types`, `npx.cmd eslint "src/**/*.{ts,tsx}"`, `npm.cmd run test:unit`, `$env:SIO_SKIP_CLIENT_MAPS='1'; npm.cmd run build`, and `node --experimental-strip-types --no-warnings=ExperimentalWarning tools/browser/phase5-e2e.mjs`.

---

## 9. Priority Remaining Tasks & Exact Instructions for Codex

1. **Commit & Push Validated Batch 6 Code First** (already verified cleanly):
   - Stage `src/client/game.css`, `src/client/scenes/BedroomScene.ts`, `src/client/services/dailySessionSync.ts`, `src/client/ui/resultsModal.ts`, `tools/browser/phase5-profile.cjs`, `tools/browser/phase5-e2e.mjs`, `docs/benchmarks/phase5/startup-final.json`, `docs/screenshots/phase5/`, `PHASE_5_HANDOVER.md`.
   - Commit on `feat/daily-game-completion` and push (`git -c http.sslBackend=openssl push origin feat/daily-game-completion`).
2. **Run Regression & Evaluation Benchmarks (Read-Only)**:
   - Run `node tools/evaluation/benchmark-scenes.mjs` and check `tools/browser/refinement-performance.cjs` / `tools/evaluation/heldout-v3.mjs` without altering anomaly rules or interpreter thresholds. Record observed numbers.
3. **Attempt Live `r/something_isoff_dev` Verification**:
   - Check port `5678` is free, set `$env:DEVVIT_APP_NAME='something-isoff'`, `$env:DEVVIT_SUBREDDIT='something_isoff_dev'`, `$env:NODE_OPTIONS='--dns-result-order=ipv4first'`, `$env:SIO_SKIP_CLIENT_MAPS='1'`.
   - Run `npx.cmd devvit whoami`. If signed in, upload private version (`npx.cmd devvit upload`) and install on `something_isoff_dev` (`npx.cmd devvit install something_isoff_dev`). Never expose tokens/secrets and never run `devvit publish`. Report any Reddit OAuth or human-in-the-loop playtest steps required accurately.
4. **Create `docs/PHASE_5_ARCHITECTURE.md` & Update `README.md` + `docs/PHASE_5_PROGRESS.md`**:
   - Document Redis schema, TTLs, replay verification, tie rankings, streaks/community stats, scheduler/trigger/menu safety, `runAs: 'USER'` comment sharing, and production checklist (`enforceDailyLockout: true`, `enableDailyScheduler: true`, `runAs: 'USER'` review).
   - Keep `PHASE_5_HANDOVER.md` updated or mark completed before final push.
5. **Run Final Gate After Last Edit & Push**:
   - Re-run `test:types`, `eslint`, `test:unit`, `build`, and `phase5-e2e.mjs` after the final edit, commit, and push to `origin/feat/daily-game-completion`. Never merge to `main`.
