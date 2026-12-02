# AGENTS.md — Something isoff

Project guidelines for AI coding assistants and developers working on **Something isoff** (`something-isoff`), a daily psychological mystery and anomaly investigation game built for Reddit Devvit Web.

## Project Context

- **Game Title**: Something isoff
- **Devvit App Name**: `something-isoff`
- **Test Subreddit**: `r/something_isoff_dev`
- **Core Vision**: The player explores seemingly ordinary 2.5D environments where reality subtly—and then dramatically—misbehaves. Gameplay prioritizes psychological surprises, environmental storytelling, deduction, anomaly discovery, successive reality shifts, and community-driven discoveries over combat or conventional jumpscares.
- **Target Platforms**: Reddit Desktop and Mobile (iOS/Android) inside Devvit Web views (inline `splash.html` feed card -> expanded `game.html` Phaser canvas).

## Tech Stack

- **Frontend / Game Engine**: Phaser `4.2.1` (WebGL-first), TypeScript `6.0.x`, Vite `8.x` (via `@devvit/start/vite`), `@devvit/web/client` (`0.15.6`)
- **Backend**: Node.js serverless runtime (`engines.node >=24.0.0`, `.nvmrc` `24.18.0`; Devvit Vite server bundle targets `node22` CJS), Hono `4.x`, `@devvit/web/server` (`0.15.6` — `redis`, `reddit`, `context`, `scheduler`, `realtime`)
- **Shared Contracts**: `/src/shared` pure TypeScript types and deterministic logic shared across client and server (no React, no tRPC, no `@devvit/public-api` / Blocks)

## Repository Layout

- `src/client/` — Browser code running inside Reddit's WebView iframe:
  - `splash.html` / `splash.ts` / `splash.css`: Inline feed entrypoint (`default` in `devvit.json`). Keep this ultra-lightweight (no Phaser import).
  - `game.html` / `game.ts` / `game.css`: Expanded Phaser gameplay entrypoint (`game` in `devvit.json`).
  - `scenes/`: Thin Phaser scene adapters (`Boot`, `Preloader`, `MainMenu`, `Game`, `GameOver`, plus future investigation scenes).
- `src/server/` — Serverless Hono backend (`dist/server/index.cjs`):
  - `index.ts`: Hono app wiring `/api/*` and `/internal/*` routes.
  - `routes/`: Endpoint modules (`api.ts`, `forms.ts`, `menu.ts`, `triggers.ts`, and future daily/leaderboard/echo routes).
  - `core/`: Server domain logic (`post.ts`, daily seed/generation, validation, Redis repositories).
  - Access `redis`, `reddit`, `context`, `scheduler`, and `realtime` here via `@devvit/web/server`.
- `src/shared/` — Pure TypeScript types, seeded PRNG, constants, and validation schemas shared between client and server. Never import `@devvit/web/server` or `phaser` here.
- `public/` — Static client assets copied to `dist/client/`.
- `tools/` — Split TypeScript configs (`tsconfig.base.json`, `tsconfig.client.json`, `tsconfig.server.json`, `tsconfig.shared.json`, `tsconfig.vite.json`).

## Architectural Principles

1. **Decouple Core Gameplay from Rendering, Input, and Backend**:
   - Keep simulation state, anomaly state machines, reality-shift progression, evidence/deduction logic, and scoring in pure TypeScript modules (`src/client/core/` or `src/shared/`) that can be unit-tested in Node without Phaser or a browser DOM.
   - Phaser scenes and renderers should observe/render state and forward player intent—never own core business rules.
   - Abstract input (keyboard + mobile touch/virtual joystick/tap) behind an intent/action interface so scenes remain input-agnostic.
   - Keep HTTP/API calls isolated in dedicated client service modules, not scattered inside Phaser scenes.
2. **Extensible, Data-Driven Anomaly Architecture**:
   - Design anomalies as composable, data-driven behaviors/rules registered by ID and triggered via room/investigation state or event hooks—never hardcode anomaly branches directly inside room scene classes.
   - Adding a new anomaly (physical, behavioral, spatial, temporal, reactive, meta, or compound) must not require rewriting existing room scenes.
3. **Deterministic & Fair Daily Challenges**:
   - Daily investigations must be seeded deterministically by UTC date / challenge ID on the server so all players face consistent layouts and anomaly rules.
   - Keep the game 100% playable solo without requiring community participation; community Echoes and collective discoveries must layer on gracefully.
4. **Performance & Simplicity First**:
   - Prioritize fast initial load (especially inline `splash.html`), small bundle/asset footprints, and steady frame rates on mobile WebViews.
   - Prioritize the core playable loop before secondary/meta features. Avoid unnecessary dependencies or overengineering.

## Coding Guidelines

### TypeScript & Style

- **Strict Compiler Rules** (`tools/tsconfig.base.json`): `strict: true`, `exactOptionalPropertyTypes: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `noUnusedLocals: true`, `noUnusedParameters: true`.
- Prefer `type` aliases over `interface`.
- Prefer named exports over default exports.
- **Never cast TypeScript types** (`as Type` or `<Type>`). Use type guards, runtime validation, or narrowed generics instead (note: a few starter template files contain legacy `as` casts; do not introduce new ones).
- Formatting is enforced via `.prettierrc` (`singleQuote: true`, `trailingComma: "es5"`, `quoteProps: "preserve"`).
- ESLint (`eslint.config.js`) enforces `@typescript-eslint/no-floating-promises: 'error'` across all `src/` files—always `await` or explicitly handle promises.

### Phaser 4 Specifics (Installed: `phaser@4.2.1`)

- This project uses **Phaser 4**, not Phaser 3. Do not copy Phaser 3-only APIs from memory:
  - Prefer `Phaser.AUTO` / WebGL (Phaser 4 deprecates the Canvas renderer).
  - FX and Masks use the unified **Filters** system (`enableFilters()`, `filters.internal` / `filters.external`), not `preFX` / `postFX` / `BitmapMask`.
  - Custom GPU effects use **RenderNodes**, not v3 `Pipeline`s.
  - Tinting uses `setTint()` + `setTintMode(Phaser.TintModes.*)`, not `setTintFill()`.
  - `Phaser.Geom.Point` is replaced by `Phaser.Math.Vector2`.
- Always clean up scene-level listeners (e.g. `this.scale.on('resize', ...)`, input/event bus listeners) on `Phaser.Scenes.Events.SHUTDOWN` / `DESTROY` so scene restarts do not leak handlers or touch destroyed GameObjects.

### Devvit Web Rules & Platform Limitations

- **Devvit Web Only**: Do NOT use `@devvit/public-api` or Blocks (`src/main.tsx`).
- **Navigation**: Use `navigateTo` from `@devvit/web/client` instead of `window.location` or `window.assign`.
- **Alerts & Modals**: Do not use `window.alert`, `confirm`, or `prompt`; use `showToast` or `showForm` from `@devvit/web/client` (or in-game Phaser/DOM UI).
- **Sharing & Downloads**: Direct file downloads are restricted in Reddit WebViews; use `showShareSheet` from `@devvit/web/client` or the Clipboard API with `showToast` confirmation.
- **Restricted Web APIs**: Geolocation, camera, microphone, and browser Notifications APIs are unavailable.
- **HTML Entrypoints**: Never put inline `<script>` tags in `.html` files; load external `.ts` modules via `<script type="module" src="...">`.
- **Server Endpoints**: Every new menu action, form handler, trigger, or scheduled task endpoint under `/internal/*` must be registered in `devvit.json`. Client API calls must go under `/api/*`.
- **Client/Server Isolation**: Never import anything from `src/server/` into `src/client/` or `src/shared/` (`@devvit/start/vite` blocks this at build time).

## Commands & Verification

- `npm run test:types` — Run TypeScript project build checks (`tsc --build`) across client, server, shared, and Vite config.
- `npm run lint` — Run ESLint (`eslint 'src/**/*.{ts,tsx}'`). _Note for Windows `cmd.exe`_: single quotes fail in `cmd.exe`; if `npm run lint` reports no matching files on Windows, run `npx eslint "src/**/*.{ts,tsx}"` in PowerShell/bash.
- `npm run test:unit` — Run Node's built-in test runner (`node --experimental-strip-types ... --test "src/**/*.test.ts"`). Requires Node.js `>=24.0.0` (`.nvmrc`: `24.18.0`).
- `npm run build` — Build client (`dist/client`) and server (`dist/server/index.cjs`) bundles via Vite.
- `npm run dev` — Run `devvit playtest` against `r/something_isoff_dev`.
- `npm run deploy` — Type-check, lint, and upload a private version via `devvit upload`.
- `npm run prettier` — Format files with Prettier.

## Development Restrictions

- Do not rename the project, game title (`Something isoff`), Devvit app (`something-isoff`), or test subreddit (`r/something_isoff_dev`).
- Do not remove or break the existing Devvit integration (`devvit.json`, `splash.html` -> `game.html` expanded mode flow, `/api/*` and `/internal/*` wiring).
- Do not add external backend services, databases, or heavy runtime dependencies without clear architectural justification.
- Do not expose authentication tokens, Reddit secrets, or `.env` values.
- Do not assume unverified Phaser 4 or `@devvit/web` APIs—check installed type definitions in `node_modules/` or official docs (`https://developers.reddit.com/docs/llms.txt`).

## Two-Developer GitHub Workflow

- Keep `main` protected and always green (`test:types`, `lint`, `test:unit`, `build` enforced by `.github/workflows/ci.yaml`).
- Work in short-lived feature branches (`feat/<area>-<topic>`, `fix/<topic>`) and merge via Pull Requests.
- Partition work cleanly along module boundaries (e.g., Simulation/Anomalies vs. 2.5D Rendering/Pipeline vs. Devvit Server/API) and agree on `src/shared/` contracts first to avoid merge conflicts.

## Phase 4.2.1 invariants

- Shared language interpretation and authored candidates live in `src/shared/evaluation/`; keep them independent of Phaser, DOM and server runtime imports. Client compatibility modules re-export these implementations.
- Standard reality preparation has no anomaly instances. Preserve its ordinary object state on Begin, clear prep evidence/counters, and repeat preparation for all three realities.
- Seven report slots remain independent of the five-anomaly generation ceiling (21 reports over three realities). Menu, nested Reports and writing freeze investigation/world/evidence; ordinary inspection does not. Finalization expires after 30 wall-clock seconds, including menus, writing and background gaps.
- Optional OpenAI interpretation is disabled by default, restricted to approved testers, and called only after session completion. Never enable billing or read secrets merely to run tests. Read `docs/AI_EVALUATION_SETUP.md` before changing this boundary.
- AI interprets text; gameplay evidence and score-v2 remain independently enforced. Provider failure stays pending and non-penalizing. Never claim mocked tests prove live provider quality.
- Browser harnesses under `tools/browser/` are development-only and must not be imported into production entrypoints. Phase 5 authoritative sessions, ranking and persistence remain out of scope.

## Physical realism and regression audit

- Furniture stays fixed for player interactions. Authored anomaly movement/disappearance remains supported; do not add pushing or dragging without a new request.
- Normal mirror visibility follows optical projection and clipping, independently of the close-observation zone used for evidence. Do not restore a distance fade/cutoff that mimics the missing-reflection anomaly.
- Changes to movement, reflection, room geometry or object interaction require an audit of affected anomaly overrides, evidence requirements, normal preparation, and reset behavior. Use actual resolved movement for animation and movement-based evidence.
- Keep visible geometry, collision footprints, depth ordering and interaction reach consistent when an anomaly moves, removes or extends an object. Prevent trapping players when geometry changes.

## Language and gameplay refinement invariants

- Compromise POS, curated WordNet senses and unique one-edit SymSpell enrich shared language interpretation. Preserve original player text, actor-scoped negation, explicit object scope and independent evidence gates. Do not rescue incomplete language using active anomalies.
- Frozen corpus `tools/evaluation/heldout-v3.mjs` is synthetic and was frozen before implementation. Never tune to its individual failures or claim human validation. Current accuracy misses the requested targets; see the refinement report.
- Public Investigation Log and Practice routes are removed. Keep the physical desk notebook, saved reports, anomaly event hooks and development-only scenario harnesses.
- A11 is the moving door handle, A46 the changing blanket, A47 two moons and A48 the rotated room broadcast. Their old log behaviors are retired.
- Preserve fixed furniture, grounded collision and existing optical mirror projection. A40 evidence requires seeing words rewrite while the physical notebook is open; A44 needs visible separation above a grounded shadow.
- Keep unfinished editor text across nested menu navigation, clear it on reality/session reset, and distinguish an explicit stable declaration from an empty assessment.
