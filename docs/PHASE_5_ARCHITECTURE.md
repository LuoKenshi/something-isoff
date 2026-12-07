# Phase 5 Architecture — Daily Game Completion, Reddit Integration & Startup Optimization

This document describes the Phase 5 architecture implemented on branch `feat/daily-game-completion` for **Something isoff** (`something-isoff`), targeting Devvit Web + Hono + Devvit Redis.

---

## 1. Progressive Startup & Asset Optimization

Startup performance was optimized while keeping all original launch and menu artwork byte-identical (`public/branding/sio-start-screen.jpg`, `public/branding/sio-loading-screen.png`, `public/branding/sio-main-menu.png`, and `public/branding/sio-start-screen.webp` for inline splash):

- **Unused asset cleanup**: Removed leftover starter assets (`public/assets/bg.png`, `public/assets/logo.png`, `public/snoo.png`), unused starter scenes (`Preloader.ts`, `MainMenu.ts`, `Game.ts`, `GameOver.ts`), and duplicate compressed `.jpg` copies of PNG branding screens.
- **Inline launch card (`src/client/splash.html` / `src/client/splash.ts`)**: Uses inline critical styles, `<link rel="preload" as="image" fetchpriority="high">` for the launch image, and ~9.3 KB JavaScript (`default.js`) with zero Phaser, anomaly engine, interpreter, audio, or unnecessary API requests.
- **Expanded startup (`src/client/game.html` / `src/client/game.ts`)**: Renders the loading screen immediately, displays the Phaser-free DOM `StartMenuOverlay` (`game.js`, 28.3 KB) once menu artwork decodes and `/api/daily/status` resolves (with `1200ms` fail-safe timeout so slow API never stalls the menu), and defers `createGame.ts` (`2.10 MB`), Web Audio preloading, and Compromise/WordNet/SymSpell warmup (`scheduleInterpreterWarmup`) until menu paint / starting a session.
- **Startup benchmarks (`tools/browser/phase5-profile.cjs`, `docs/benchmarks/phase5/startup-before.json` -> `startup-final.json`)**:
  - Total runtime footprint: `7,242,934 B` -> `6,424,923 B` (`-818,011 B`; starter assets `437,439 B -> 0 B`).
  - Desktop `menuInteractiveMs`: Cold `1,759 ms -> 437 ms` (`-75.2%`), Warm `685 ms -> 204 ms` (`-70.2%`).
  - Throttled Mobile (3G + 4x CPU) `menuInteractiveMs`: Cold `27,514 ms -> 15,982 ms` (`-41.9%`), Warm `2,965 ms -> 458 ms` (`-84.6%`).

---

## 2. Shared Pure Simulation & Server Replay Verification

To keep deterministic gameplay parity without loading Phaser or DOM APIs on Node serverless endpoints:

- **Shared game modules (`src/shared/game/`)**: Extracted 22 pure simulation modules (PRNG, room geometry & physics, movement, mirror reflection projection, desk notebook, object state store, interaction rules, 48 anomaly definitions, `AnomalyEngine`, scenario generator, session manifests, deduction evaluator, and `InvestigationSessionManager`) with 1-line re-exports in `src/client/core/`.
- **Action trace & replay verifier (`src/shared/dailyContract.ts`, `src/shared/dailyReplayVerifier.ts`)**:
  - During `investigating`, `DailySessionSync` records bounded `RealityActionEvent` entries (`step`, `inspect`, `action`, capped at `MAX_ACTION_EVENTS_PER_REALITY`) and syncs incremental batches with `eventCursor` + `normalClockAtBegin` in `POST /api/daily/checkpoint` and `POST /api/daily/submit-reality`.
  - When a reality is submitted (or auto-locked on timer expiry / UTC midnight), `replayRealityActions` replays events chronologically through a fresh `AnomalyEngine` and `SessionObjectStateStore`, clamps impossible teleport jumps between positions (`STEP_SPEED_CLAMP`), evaluates deductions with `evaluateRealitySubmission` + `score-v2`, and refuses credit if required gameplay observation evidence was not legitimately triggered.

---

## 3. Devvit Redis Schema & Authoritative Session Storage

All persistence uses Devvit's installation-scoped Redis (`@devvit/web/server` `redis`), abstracted via `RedisStoreAdapter` and `runWatchedTransaction` (`src/server/core/redisStore.ts`) so `InMemoryRedisStore` exercises identical optimistic `WATCH`/`MULTI`/`EXEC` transaction semantics in unit & Playwright tests.

| Key Pattern                                      | Structure   | Purpose & Retention                                                                                                                                                   |
| ------------------------------------------------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `daily:manifest:v1:<challengeId>`                | JSON string | Immutable UTC daily 3-reality manifest (`<challengeId> = YYYY-MM-DD`), generated deterministically with prior-day anomaly deduplication. `90d` TTL.                   |
| `daily:official:v1:<challengeId>:<userId>`       | JSON string | Official attempt record (`attemptId`, monotonic `revision`, phase, timers, `paused`/`pausedReason`, drafts, locked results, final summary). `90d` TTL.                |
| `daily:devAttempt:v1:<challengeId>:<userId>`     | JSON string | Isolated `dev-replay` attempt when `enforceDailyLockout: false` or user is moderator / `developerTestingUsers`. Never writes official rankings or streaks. `90d` TTL. |
| `daily:trace:v1:<attemptId>`                     | JSON string | Per-reality chronological `RealityActionEvent[]` trace for server verification. `90d` TTL.                                                                            |
| `daily:board:v1:<challengeId>`                   | ZSET        | Official installation-scoped daily leaderboard (`score` -> `userId`). `90d` TTL.                                                                                      |
| `daily:boardMeta:v1:<challengeId>`               | Hash        | Display metadata per `userId` (`username`, `score`, `accuracyPercent`, `correctDiscoveries`, `completedAtMs`). `90d` TTL.                                             |
| `daily:community:v1:<challengeId>`               | JSON / Hash | Aggregate daily counts (`completions`, `totalScore`, `totalAccuracy`, `perfectScores`). `90d` TTL.                                                                    |
| `daily:userStats:v1:<userId>`                    | JSON string | Persistent investigator profile (`currentStreak`, `bestStreak`, `personalBestScore`, `personalBestAccuracy`, `totalCompleted`, `lastCompletedUtcDate`).               |
| `daily:finalizedGuard:v1:<challengeId>:<userId>` | String (NX) | Idempotency guard ensuring official completion metrics & streaks increment at most once per user per challenge. `90d` TTL.                                            |
| `daily:post:v1:<challengeId>`                    | JSON string | Record of created Daily Mystery post (`postId`, `pinnedCommentId`, `displayNumber`, `creatorType`). `90d` TTL.                                                        |
| `daily:postLock:v1:<challengeId>`                | String (NX) | Concurrency lock preventing duplicate daily post creation.                                                                                                            |
| `daily:postById:v1:<postId>`                     | JSON string | Reverse lookup (`t3_... -> challengeId/utcDate/displayNumber`) for detecting historical posts after `00:00 UTC`. `90d` TTL.                                           |
| `daily:shared:v1:<challengeId>:<userId>`         | String (NX) | Duplicate-comment guard for user scorecard sharing. `90d` TTL.                                                                                                        |

### Server-Authoritative Timing & Conflict Rules (`src/server/core/dailyService.ts`)

- **Cross-device Continue**: `GET /api/daily/status` returns active attempt snapshot (`canContinue`, current phase/timers/objects/drafts/revision) regardless of device/WebView.
- **Monotonic revision control**: Client sends `revision` on `checkpoint`, `pause`, and `submit-reality`. Stale revisions fail with `409 Conflict` returning `latestAttempt`, triggering client `reconcileFromServerAttempt`.
- **Pause vs. Offline Gap Deduction**: Explicit menu/report pauses freeze investigation timers; unpaused wall-clock gaps since `lastActiveAtMs` are deducted on server contact (`investigating` -> auto-enters `finalizing_deductions` if 120s expires; `finalizing_deductions` runs against an unpausable 30s `finalizingDeadlineAtMs` wall-clock deadline and auto-locks on expiry).
- **UTC Midnight Cutoff (`00:00 UTC`)**: Unfinished active attempts expire (`410 DAILY_EXPIRED`) when UTC date rolls over; older `t3_...` posts show completed official results (if earned) or an expired notice (`isPostExpired: true`).

---

## 4. Leaderboards, Streaks & Community Stats (`src/server/core/dailyRankings.ts`)

- **Installation-Scoped Rankings**: Uses Redis ZSET `daily:board:v1:<challengeId>` ranked purely by server-verified `score` (zero speed tiebreaker). Ranks apply standard competition numbering (`1, 1, 3`).
- **Top 50 + Out-of-Range Caller Rank**: `GET /api/daily/leaderboard` returns top 50 entries, caller highlight (`isCaller`), and explicit `callerRank` / `callerEntry` lookup when the caller places below #50.
- **Streaks & Community Stats**: Completing an official challenge updates consecutive UTC-day streaks (`previousUtcDateString` check), personal best score/accuracy, total completed count, and daily community averages/perfect-1000 count under an `NX` finalization guard (`daily:finalizedGuard:v1:<challengeId>:<userId>`).

---

## 5. Reddit Integration, Spoiler-Free Sharing & App Settings

- **Scheduled & Moderator Posts (`src/server/core/dailyPosts.ts`, `scheduler.ts`, `menu.ts`, `triggers.ts`)**:
  - Creates `"Something isoff — Daily Mystery #NNN"` custom posts with one pinned, distinguished APP comment (`"Daily Mystery #NNN — Investigator Log & Score Thread"`) idempotently under `daily:postLock:v1:<challengeId>` + `daily:post:v1:<challengeId>`, recovering if post creation succeeded before comment pinning.
  - Moderator subreddit menu actions: `Create / Recover Daily Mystery` (`/internal/menu/post-create`) and `Reset My Dev Test Attempt` (`/internal/menu/reset-test-attempt`).
- **Spoiler-Free Review & Scorecard Sharing (`src/client/ui/resultsModal.ts`, `POST /api/daily/share`)**:
  - **Things you missed** renders anomaly titles only (`.nl-missed-title`, zero explanations or hints).
  - **Share to Comments** opens an explicit confirmation preview (`GET /api/daily/share-preview`) containing only Challenge #, Score, Accuracy, Anomalies Found, and Streak (zero anomaly names/spoilers), then posts as a reply to the pinned thread comment via `runAs: 'USER'` (`permissions.reddit.asUser: ["SUBMIT_COMMENT"]`), falling back cleanly to `Copy Score` if unavailable or declined.
- **Development vs. Production Launch Settings (`devvit.json`)**:
  - `enforceDailyLockout`: **`false`** by default (keeps repeated dev runs isolated as `dev-replay` once today's official score exists). **Set `true` in subreddit App Settings for public launch.**
  - `enableDailyScheduler`: **`false`** by default (prevents unprompted automatic posts on `r/something_isoff_dev`). **Set `true` in App Settings for automated `00:00 UTC` posts.**
  - `dailyEpochUtc`: `"2026-12-01"` (`#001` epoch reference).
  - `developerTestingUsers`: Comma-separated Reddit usernames/IDs allowed `dev-replay` when strict lockout is active.
  - `permissions.reddit.asUser`: Includes `SUBMIT_COMMENT` (must be approved during Reddit App Review for `runAs: 'USER'` comment posting; until approved, `Copy Score` provides full fallback).
