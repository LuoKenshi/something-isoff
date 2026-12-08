# Something isoff

Room polish now includes richer TV/window views, consistent chair and mirror details, numbered clock inspection, clearer action placement, an anomaly-free action-led tutorial and local CC0 foley. See the [room polish and regression report](docs/ROOM_POLISH_REPORT.md).

> _"Everything seems normal. That doesn't mean it is."_

**Something isoff** is a daily psychological mystery and environmental anomaly investigation game built for **Reddit Devvit Web**. Explore seemingly ordinary 2.5D rooms, interact with everyday objects, uncover reactive and subtle anomalies, record deductions across shifting realities, and piece together how reality is misbehaving.

**Current Status:** Phase 6.2 release refinement (see [release verification](docs/PHASE_6_2_RELEASE.md)). Phase 5 Daily Mystery & Reddit integration (`feat/daily-game-completion`): 48 physical room anomalies, unlimited preparation per reality, three 120-second investigations, seven reports per reality, up to five compatible anomalies, progressive startup optimization, spoiler-free missed-anomaly review, Devvit Redis authoritative daily challenges, server-side replay verification, competition-tie leaderboards, UTC streaks, daily community stats, and Reddit Daily Mystery post/scorecard integration. See [Phase 5 architecture](docs/PHASE_5_ARCHITECTURE.md) and [interpreter refinement report](docs/INTERPRETER_REFINEMENT_REPORT.md). External AI evaluation remains disabled by default.

---

## Tech Stack

- **Frontend / Engine:** [Phaser](https://phaser.io/) `4.2.1` (WebGL-first, procedural 2.5D rendering), TypeScript `6.0.3`, Vite `8.3.7`
- **Devvit Platform:** `@devvit/web` `0.15.6` (`client` & `server`), `devvit` CLI `0.15.6`
- **Backend:** [Hono](https://hono.dev/) `4.13.17` on Node.js (`>=24.0.0`, `.nvmrc`: `24.18.0`)
- **Quality & Testing:** Node.js built-in test runner (`node --test`), `tsc --build`, ESLint `10.x`, Prettier `3.x`

---

## Project Architecture

```text
src/
├── client/
│   ├── audio/          # Web Audio procedural sound cue synthesizer
│   ├── core/           # Pure TS game logic (anomalies, session state machine, deduction validation, camera layout, movement, occlusion, PRNG)
│   ├── input/          # Keyboard/mouse controller & responsive mobile virtual joystick
│   ├── render/         # Procedural 2.5D room shell, cached object textures & character/reflection renderers
│   ├── scenes/         # Thin Phaser scene adapters (Boot, BedroomScene)
│   ├── ui/             # Screen-space HUD, Start Menu, Tutorial, Inspection, Pause Menu, Reports/Review, Transitions & Results UI
│   ├── splash.html/ts  # Lightweight inline Reddit feed card entrypoint
│   └── game.html/ts    # Expanded Devvit WebView Phaser entrypoint
├── server/
│   ├── core/           # Server domain helpers (Devvit post creation)
│   ├── routes/         # Hono /api/* and /internal/* handlers
│   └── index.ts        # Serverless Hono entrypoint
├── shared/             # Pure shared contracts (client & server)
public/                 # Static assets copied to dist/client/
tools/                  # Split TypeScript configs (base, client, server, shared, test, vite)
```

For architectural rules and coding conventions (strict TypeScript, zero `as` casts, Phaser 4 API guidelines, Devvit Web restrictions), see [AGENTS.md](AGENTS.md).

---

## Prerequisites & Setup

- **Node.js:** `>=24.0.0` (recommended: `24.18.0` via `.nvmrc`)
- **npm:** `>=10.x` (bundled with Node 24)
- **Git:** Installed and configured (`user.name`, `user.email`)

### Clone & Install Dependencies

```bash
git clone https://github.com/<your-username>/something-isoff.git
cd "Something isoff"
npm ci
```

> **Windows PowerShell Note:** If script execution policy blocks `npm.ps1`, run `npm.cmd` and `npx.cmd` instead (for example `npm.cmd ci` and `npm.cmd run test:unit`).

---

## Local Development & Devvit Playtest

1. **Authenticate Devvit CLI (first time):**
   ```bash
   npm run login
   ```
2. **Start the Windows playtest on r/something_isoff_dev.** Run in PowerShell:

   ```powershell
   Set-Location -LiteralPath 'C:\dev\Something isoff'
   .\dev-local.ps1
   ```

   The launcher checks the folder, app name and subreddit before running `npm.cmd run dev`. Its child process uses IPv4-first DNS and skips client source maps. These settings apply only to this playtest. If port 5678 is occupied, the launcher warns and exits. Stop the previous playtest with Ctrl+C in its own terminal before switching projects. Open the Reddit URL printed when Devvit reports **Playtest ready**.

3. **Production build (without uploading):**
   ```bash
   npm run build
   ```

> Collaborators must have access to the Devvit app (`something-isoff`) or configure their own test subreddit in a local branch/environment without committing private credentials or tokens.

---

## Automated Verification Commands

```bash
npm run test:types   # TypeScript composite build check (tsc --build)
npm run lint         # ESLint across src/**/*.{ts,tsx}
npm run test:unit    # 133 tests (anomaly engine, NL interpreter, 1,000-seed generator, Redis daily service & replay verifier)
npm run build        # Vite client + server production bundle
npm run prettier     # Format all files with Prettier
```

All four CI checks (`test:types`, `lint`, `test:unit`, `build`) run automatically on pushes and pull requests to `main` via `.github/workflows/ci.yaml`.

---

## Controls (Desktop & Mobile)

| Action                                           | Desktop                                   | Mobile / Touch                          |
| ------------------------------------------------ | ----------------------------------------- | --------------------------------------- |
| Move character                                   | `WASD` or Arrow keys                      | Lower-left Virtual Joystick             |
| Interact / Inspect object                        | `E` or Left-click nearby object           | Tap object or `ACT` button              |
| Read pillow note (when exposed)                  | `V` or Prompt chip                        | Tap `Read Note` chip                    |
| Record deduction                                 | `F` / contextual Report / Menu -> Reports | Contextual Report / Menu -> Reports     |
| Review / Submit reality / End Orientation        | Menu -> Submit / preparation Begin        | Menu -> Submit / preparation Begin      |
| Inspection Zoom / Reset Overview                 | Mouse wheel / `+` / `-`, `0` or `R`       | `+` / `−` / `FIT` pill (top-right)      |
| Toggle touch controls on desktop                 | `T`                                       | Enabled automatically on touch devices  |
| Developer overlay / Reset _(development builds)_ | `F3` or `` ` ``, `F9` reset               | Configurable via `DEV_CONTROLS_ENABLED` |

---

## Two-Developer Git Workflow

- **`main`:** Protected stable checkpoint branch — always kept green (`test:types`, `lint`, `test:unit`, `build`).
- **Feature Branches:** Branch from `main` using `feat/<area>-<topic>` or `fix/<topic>`.
- **Pull Requests:** Partition work cleanly (e.g., Simulation/Session vs. 2.5D Rendering vs. Devvit Server/API), agree on `src/shared/` contracts first, and merge only after all checks pass and code review completes.

---

## Development Roadmap

- [x] **Phase 0 & 0.5:** Devvit Web baseline & toolchain setup
- [x] **Phase 1 & 1.1:** Playable 2.5D bedroom diorama, humanoid character, collisions, occlusion & responsive overview/inspection camera
- [x] **Phase 2:** Contextual interaction system, live mirror reflection, inspection modals, sound cues & observation notebook
- [x] **Phase 3:** Modular `AnomalyEngine` (`A01`–`A12`), seeded scenarios, structured deduction validation & paginated log
- [x] **Phase 4 (`v0.4.0`):** Session state machine, start menu, guided tutorial, orientation period, 3-reality progression, draft/stable submissions, transitions & results breakdown
- [x] **Phase 4.1 / 4.1.1:** Natural-language anomaly deduction pipeline, contextual pronoun resolution, compound symptom aggregation, 150s/30s finalisation lock, clearer Channel Zero visuals, simplified `score-v2` results & scrollable review UI
- [x] **Phase 4.2:** Expanded 48-anomaly registry (`A01`–`A48`), deterministic + fresh seeded randomisation (`ScenarioGenerator`), unlimited `"Look around"` prep, spoiler-free inspection text, specific NL rejection feedback & disabled-by-default server `/api/evaluate-deduction` boundary
- [x] **Phase 5:** Authoritative Daily Challenges (UTC seeded manifests), Devvit Redis persistence, cross-device Continue, server replay verification, installation-scoped ranked leaderboards, UTC streaks, Reddit Daily Mystery posts & spoiler-free scorecard sharing, and startup optimization
- [ ] **Phase 6:** Community discoveries & Echo system

---

## License

See [LICENSE](LICENSE).

## Phase 5 Daily Mystery & Reddit Integration

Official Daily Mysteries run on a server-authoritative **00:00 UTC** schedule in Devvit Redis (`docs/PHASE_5_ARCHITECTURE.md`):

- **Moderator Subreddit Menu Actions (`r/something_isoff_dev`)**:
  - **Create / Recover Daily Mystery**: Idempotently creates `"Something isoff — Daily Mystery #NNN"` with one pinned investigator score thread comment.
  - **Reset My Dev Test Attempt**: Clears only the caller's own attempt records for today's challenge so moderators/testers can replay freshly on the test subreddit.
- **App Installation Settings (`devvit.json`)**:
  - `enforceDailyLockout` (default `false`): Set `true` in production for strict one official completion per UTC day; while `false`, subsequent completions run cleanly as isolated `dev-replay` runs.
  - `enableDailyScheduler` (default `false`): Set `true` for automated `0 0 * * *` daily subreddit posts at UTC midnight.
  - `dailyEpochUtc` (default `"2026-12-01"`): Base UTC date mapping to `Daily Mystery #001`.
  - `developerTestingUsers`: Comma-separated Reddit usernames or IDs allowed `dev-replay` when strict lockout is enabled.

### Manual Live Verification Steps on `r/something_isoff_dev`

1. Run `.\dev-local.ps1` (or `npx devvit upload` + `npx devvit install something_isoff_dev`).
2. Open `r/something_isoff_dev` -> Subreddit Mod Menu -> **Create / Recover Daily Mystery**.
3. Open the inline launch card -> click **Start**, verify the expanded menu appears quickly, and start **Today's Mystery**.
4. Pause or reload mid-run to verify **Continue** restores timers/drafts from Devvit Redis across reloads/devices.
5. Complete all three realities to confirm official rank (`#N`), UTC streak, community stats, **Share to Comments** spoiler-free preview / `Copy Score` fallback, and spoiler-free title-only **Things you missed**.

## Phase 4.2.1 playtesting

Every reality now begins with unlimited Look around. Begin preserves the ordinary room state. Writing or editing a report hides and freezes the world and pauses investigation time; ordinary inspection keeps time running. The final 30-second reporting window still counts down. You have seven report slots per reality; generation has a separate five-anomaly ceiling. Menu and Reports pause investigation time; finalization still expires after 30 wall-clock seconds. Score-v2 is unchanged.

Read the [implementation and manual test report](docs/PHASE_4_2_1_REPORT.md), [48-anomaly baseline audit](docs/BASELINE_AUDIT.md), [timing/generator policy](docs/SCENARIO_GENERATION.md), and [AI setup](docs/AI_EVALUATION_SETUP.md). The AI path is implemented but disabled and has not been live-tested. Broader natural-language accuracy remains limited offline; measured misses are documented.

## Fetch Domains

- `api.openai.com`: optional server-side interpretation of short fictional-room reports after a completed session, restricted to approved consenting testers in `r/something_isoff_dev`. The server sends only sanitized report text, selected object IDs and authored definitions. No Reddit identity, gameplay evidence or score is sent. Generated explanations are never shown. Fetch approval, privacy/age review and explicit paid-usage approval are required before enabling the disabled settings. See [configuration, retention and safeguards](docs/AI_EVALUATION_SETUP.md).

The public main menu offers Play, How to Play and Play Tutorial. Practice and the Investigation Log have been removed. Use Menu -> Reports to add, edit or delete saved reports; Menu -> Submit ends exploration and starts the final reporting window. Menu -> Abandon returns home without evaluating the current investigation.
