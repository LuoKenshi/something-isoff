# Phase 5 Progress Checkpoints — Something isoff

Branch: `feat/daily-game-completion`

## Completed Batches

- **Baseline Integration (`9e9d5ec`, `b4de4e2`)**:
  - Committed preserved `anomalyEngine.ts` + `anomalyEngine.test.ts` A24/A25 lamp visibility and relative-movement evidence gates.
  - Committed Windows Devvit playtest helper (`dev-local.ps1`), optional sourcemap skip (`vite.config.ts`), and `README.md` run instructions.
- **Batch 1 — Startup Optimization & Spoiler-Free Review**:
  - Removed unused starter assets (`public/assets/bg.png`, `public/assets/logo.png`, `public/snoo.png`), unused scenes (`Preloader.ts`, `MainMenu.ts`, `Game.ts`, `GameOver.ts`), and superseded `.jpg` duplicates of PNG loading/menu artwork (`-855 KB` total runtime footprint).
  - Preserved original resolution and quality of `sio-start-screen.jpg`, `sio-loading-screen.png`, and `sio-main-menu.png`.
  - Added critical inline CSS and `fetchpriority="high"` image preloads in `splash.html` and `game.html` (removing competing menu-artwork `<link rel="preload">` from `game.html`).
  - Converted `StartMenuOverlay` into a Phaser-free standalone DOM overlay rendered immediately once `sio-loading-screen.png` and `sio-main-menu.png` decode, deferring `createGame.ts` (Phaser + `BedroomScene`) until 180ms after menu paint (or immediately on click) and deferring interpreter warm-up and audio clip preloading until active investigation starts.
  - Updated `ResultsModal` "Things you missed" section to display official anomaly titles only, removing descriptions and hints.

## Current Work

- **Batch 2**: Authoritative daily challenge manifests, Redis persistence schema, authenticated identity, cross-device Continue, revision/concurrency safety, server timing/rollover, and development replay isolation.

## Remaining Tasks

- **Batch 3**: Server-side evaluation/scoring validation, idempotent finalization, and Redis leaderboards + UI.
- **Batch 4**: Automated UTC daily custom posts, scheduler safety, moderator recovery action, pinned score-sharing thread, and `runAs: 'USER'` Share to Comments with preview & fallback.
- **Batch 5**: Streaks, personal bests, completion stats, and daily community aggregates.
- **Batch 6**: Full unit, mocked-Redis/Reddit, browser multi-viewport, live `r/something_isoff_dev` playtest verification, and Phase 5 documentation.

## Configuration Requirements & Decisions

- `DAILY_REPLAY_ENABLED` / lockout enforcement stays disabled by default during development behind trusted server-side configuration.
- `vite build` with `SIO_SKIP_CLIENT_MAPS=1` used for Devvit playtests; lossless startup asset layout measured via `tools/browser/phase5-profile.cjs`.
