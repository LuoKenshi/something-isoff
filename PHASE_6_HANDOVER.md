Phase 6.1 checkpoint, 2026-12-07

Branch feat/phase-6-1 starts at Phase 5 34ec3b8.
Pushed checkpoints 39dec25 (baselines), 57d24bf (three human reports and replay diagnostic), a328c62 (wardrobe doors/handles).

This assignment remains incomplete. Fresh corpus recognizes 16/48 valid descriptions and accepts 3/48 invalid descriptions, both before and after changes. Zero absent/hidden credit. Existing 144 positive / 216 negative regression corpus passes completely. Fresh individual failures must remain held out unless explicitly retired into development examples.

Implemented compositional retained liquids, recursive scale and fixed page spreads. All three exact reports passed direct and shared replay evaluations with constructed fixtures. No original Reddit traces are available. tools/evaluation/inspect-replay.mjs accepts the A05/A39/A41 JSON fixtures under docs/benchmarks/phase61. It compares client compatibility exports against authoritative replay evaluation. Browser textarea-to-results test tmp/ui61.cjs needs successful completion, currently obstructed by an automatically reopened menu in the test harness. Production Phase 5 E2E passed once with the earlier startup state. Latest run is tmp/e2e61final.log.

133 unit tests, types, lint and build passed before the final startup edits. Repeat required checks for final startup. Updated originals of loading/menu PNGs remain intact. Added lossless WebP derivatives, decoded RGBA comparison passed, saving 1199933 download bytes. Pillow was installed only under ignored tmp/phase61-image-tools. No project dependency changed.

Uncommitted startup changes start daily status in parallel with image loading, use lossless copies and show Checking session until status resolves. Fixed existing late-status callback using isAttemptActive, since isCurrentAttempt returns false after ready. Final browser/startup validation remains pending. Original profile used an incorrect Playwright timeout argument, fix is in progress. tmp/start61.log and docs/benchmarks/phase5/startup-phase61-final.json must be checked for freshness. Prior intermediate metric file may be stale. Never claim it validates the latest implementation.

Baseline simulated mobile cold menu 15935 ms and menu-to-prep 13786 ms. Desktop cold 251/1709 ms. No live Reddit host timing was collected. Source-map attribution is docs/benchmarks/phase61/bundle.json, Phaser approximately 1.27 MB, Compromise 259 KB, evaluator 137 KB, WordNet 8 KB. createGame.js remains roughly 2.1 MB. Startup optimization needs further evidence and review.

Port 5678 belongs to Octo Drop node PID 5772 at inspection. It was left running. User must stop the recognized Octo Drop playtest before running .dev-local.ps1, or an explicitly supported alternative port must be verified. Do not kill unrelated processes.

All-48 audit table exists under docs/benchmarks/phase61/audit.md but only A05 has before/after graphical inspection. Remaining visual audit, larger heldout corpus, broader semantic architecture improvements, actual Reddit production version parity, meaningful performance review and final report remain pending. Preserve original artwork, Phase 5 persistence/timing/scoring and disabled external AI.

Commands from C:devSomething isoff
npm.cmd run test:types
npm.cmd run lint
npm.cmd run test:unit
npm.cmd run build
node tools/evaluation/benchmark-scenes.mjs after phase61
node tools/benchmark-language-refinement.mjs phase61
node tools/evaluation/inspect-replay.mjs docs/benchmarks/phase61/A41.json
node tools/browser/phase5-profile.cjs phase61-final
node tools/browser/phase5-e2e.mjs

Do not overwrite Phase 5 screenshots. Set SIO_SCREENSHOT_DIR for the E2E tool.
