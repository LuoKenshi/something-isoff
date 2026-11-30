# Something isoff

> _"Everything seems normal. That doesn't mean it is."_

**Something isoff** is a daily psychological mystery and environmental anomaly investigation game built for **Reddit Devvit Web**. Explore seemingly ordinary 2.5D rooms, interact with everyday objects, uncover reactive and subtle anomalies, record deductions across shifting realities, and piece together how reality is misbehaving.

**Current Status:** **Phase 4.2 (`feat/phase-4-2-expanded-reality`)** — Expanded **48-anomaly library** (`A01`–`A48`, [docs/ANOMALY_CATALOGUE.md](docs/ANOMALY_CATALOGUE.md)), compatibility-checked seeded scenario randomisation (`Play`, `Random Practice`, and `DailyChallengeIdentity` contracts ready for Phase 5), unlimited `"Look around"` preparation before `Begin`, `3 × (150s + 30s)` realities, spoiler-free inspection descriptions, expanded natural-language evaluation (`kb-v1.0`, `nl-eval-v2`) with opt-in server `/api/evaluate-deduction` AI fallback (disabled by default; zero automatic API charges), and `score-v2` provisional results (`docs/NL_DEDUCTION_ARCHITECTURE.md`). Authoritative daily server seeds, Redis persistence, and leaderboards follow in Phase 5.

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
│   ├── ui/             # Screen-space HUD, Start Menu, Tutorial, Inspection, Notebook, Draft/Review, Transitions & Results UI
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
2. **Start live Reddit playtest on the test subreddit (`r/something_isoff_dev`):**
   ```bash
   npm run dev
   ```
   This runs `devvit playtest`, watching and bundling client (`dist/client/`) and server (`dist/server/index.cjs`) changes live into Reddit.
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
npm run test:unit    # 92 tests (including 1,000-seed, 48-anomaly and mocked server tests)
npm run build        # Vite client + server production bundle
npm run prettier     # Format all files with Prettier
```

All four CI checks (`test:types`, `lint`, `test:unit`, `build`) run automatically on pushes and pull requests to `main` via `.github/workflows/ci.yaml`.

---

## Controls (Desktop & Mobile)

| Action                                     | Desktop                             | Mobile / Touch                          |
| ------------------------------------------ | ----------------------------------- | --------------------------------------- |
| Move character                             | `WASD` or Arrow keys                | Lower-left Virtual Joystick             |
| Interact / Inspect object                  | `E` or Left-click nearby object     | Tap object or `ACT` button              |
| Read pillow note (when exposed)            | `V` or Prompt chip                  | Tap `Read Note` chip                    |
| Record deduction                           | `F` or `REPORT` HUD pill            | `REPORT` pill (above `ACT` or HUD)      |
| Review / Submit reality / End Orientation  | `SUBMIT` / `BEGIN` HUD pill         | `SUBMIT` / `BEGIN` HUD pill             |
| Open Investigation Log                     | `N` or `LOG` HUD pill               | `LOG` HUD pill                          |
| Inspection Zoom / Reset Overview           | Mouse wheel / `+` / `-`, `0` or `R` | `+` / `−` / `FIT` pill (top-right)      |
| Toggle touch controls on desktop           | `T`                                 | Enabled automatically on touch devices  |
| Developer overlay / Reset _(Practice/Dev)_ | `F3` or `` ` ``, `F9` reset         | Configurable via `DEV_CONTROLS_ENABLED` |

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
- [ ] **Phase 5:** Authoritative Daily Challenges (UTC seeded manifests), Redis persistence, server deduction verification & ranked scoring
- [ ] **Phase 6:** Community discoveries, Echo system, daily Reddit post automation & final polish

---

## License

See [LICENSE](LICENSE).

## Phase 4.2.1 playtesting

Every reality now begins with unlimited Look around. Begin preserves the ordinary room state. Writing or editing a report hides and freezes the world and pauses investigation time; ordinary inspection keeps time running. The final 30-second reporting window still counts down. You have five report slots; generation remains capped at three anomalies. Score-v2 is unchanged.

Read the [implementation and manual test report](docs/PHASE_4_2_1_REPORT.md), [48-anomaly baseline audit](docs/BASELINE_AUDIT.md), [timing/generator policy](docs/SCENARIO_GENERATION.md), and [AI setup](docs/AI_EVALUATION_SETUP.md). The AI path is implemented but disabled and has not been live-tested. Broader natural-language accuracy remains limited offline; measured misses are documented.

## Fetch Domains

- `api.openai.com`: optional server-side interpretation of short fictional-room reports after a completed session, restricted to approved consenting testers in `r/something_isoff_dev`. The server sends only sanitized report text, selected object IDs and authored definitions. No Reddit identity, gameplay evidence or score is sent. Generated explanations are never shown. Fetch approval, privacy/age review and explicit paid-usage approval are required before enabling the disabled settings. See [configuration, retention and safeguards](docs/AI_EVALUATION_SETUP.md).
