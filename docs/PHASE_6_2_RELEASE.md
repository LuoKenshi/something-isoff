# Phase 6.2 release verification

Working directory: `C:\dev\Something isoff`. The OneDrive checkout was not used.

## Visual direction and controls

The broader charcoal/red/white redesign was removed after the user's correction. Original navy gradients, panel geometry, secondary buttons, orange gradients and artwork remain. Changes are locally hosted Barlow regular/bold (44,984 bytes), modest text sizing, transparent redundant header/footer separators, and CSS chevrons with accessible names. No emoji navigation glyphs.

Desktop zoom retains `hudLayout` positioning. Touch controls require a coarse primary pointer and touch capability; a touchscreen alone does not enable them on mouse-driven PCs. Mobile zoom is bottom-centred with safe-area spacing. Preparation is raised above controls, including landscape. The reference-based joystick uses separately cached canvas base/thumb textures. The supplied hand PNG is lazily loaded for touch environments and uploaded as a 192px texture; original artwork is preserved. Its source download is 1,227,912 bytes, so the hand can arrive after the room on slow connections. A future lossless asset-processing pass could reduce this download. No desktop hand-image request is required.

Original joystick reference is archived under `docs/artwork`; it is not shipped as an unused runtime download. Pointer release/cancel, window blur, hidden documents and overlay suppression reset movement. Phaser supports three active pointers. The Interact control retains a keyboard-accessible named button. Actual simultaneous movement/interaction still needs Android verification.

Screenshots: `docs/screenshots/phase62/before` (pre-redesign), `restored` (approved direction). `after` documents the rejected intermediate design, not the release appearance. Production browser E2E covers all six requested viewport sizes, daily Begin/Continue/three realities/results/review/leaderboard and simulated sharing. Separate control harness verifies analog motion and centre reset at all four touch sizes. These are Chrome tests, not Reddit Android tests.

## Daily release policy

Official once-per-day policy is mandatory server-side, even if a saved legacy setting is false. Trusted Reddit identity u/ProEplayz is the only replay identity; moderator status and legacy tester lists do not grant access. Each replay stores a fresh independent manifest. Reset deletes only the replay key, preserving official progress and statistics. Existing official results take priority when reopening results. Tutorial remains separate.

The intended development installation automatically enables its midnight scheduler; other installations still require explicit scheduler opt-in. The server logs effective policy, app version and installation when creating/recovering a daily post. Remote effective-policy confirmation remains part of live release testing.

## Persistent rotation

`daily:rotation:v1` stores epoch, cycle, used IDs, last appearances and pair recency without expiration. New manifest and deck are committed in the same WATCH/MULTI/EXEC transaction. Existing published manifests are returned unchanged; new manifests do not expire. Retries do not consume a second deck. Redis is installation scoped. A new documented epoch starts on the first newly generated day: historical rotation cannot be reconstructed from reliable live data here, so no historical coverage is claimed.

Only unused cycle entries can be selected. Compatibility, discovery effort, slow-anomaly budget and report cost reuse the original generator constraints. Oldest appearances take priority with seeded tie-breaking and pair recency. Yesterday is excluded; duplicates within a day are excluded. Incompatible cycle tails remain eligible and are placed in a later empty reality. Constrained realities may contain fewer anomalies, never more than five. Three realities and the original stable-reality policy remain.

4,000-day deterministic simulation: 715 complete cycles, inclusive cycle duration mean 6.512 days, minimum 5, maximum 9. Each anomaly appears 715 or 716 times. Shortest interval 3 days. Zero consecutive-day repeats, compatibility violations, stalled cycles or identical whole-day arrangements. There are 3,277 repeated individual reality ID configurations over the entire 4,000-day history (including inevitable singleton repeats); this is not a claim of zero lifetime repetition. Per-anomaly frequencies and mean intervals: `docs/benchmarks/phase62/rotation.json`. Tests also cover concurrent publication, immutable retries, store isolation and replay separation.

## Reddit sharing and live limitations

The old server default disabled scheduling and allowed a generic post to run the current daily manifest without creating an official post/thread. The public feed inspected on December 8 showed the old generic post `1y6prur`, titled something-isoff. This supports the missing-official-post explanation for #008, but does not establish its live Redis contents: those were not accessible.

Recovery now looks for a matching app-authored daily post before creating one, validates post challenge data, scans app-authored top-level comments for the exact score-thread text, restores missing identifiers and retries distinguish/sticky. Network read errors abort recovery rather than being interpreted as deletion. Search limits are 100 app posts and 1,000 top-level comments. Reddit writes and Redis writes are not one distributed transaction; recovery reduces duplicate risk but does not promise exactly-once publication during arbitrarily long network outages.

Shares still require explicit confirmation and use USER attribution with the server-persisted official score. Copy Score remains available and errors use natural wording. Official-post navigation is supplied in the preview. Mocked gateway tests prove recovery and USER request routing, not real Reddit posting or approval. A live authenticated player must verify parent and author. No app-account substitute is used.

## Performance and regression evidence

Phase 6.1 lossless loading/menu derivatives save 1,199,933 downloaded bytes; source artwork is preserved. Daily status runs concurrently with artwork loading and late status callbacks remain valid after ready. Static-host startup profile: throttled cold menu 10,043ms versus previous 15,935ms; cold menu-to-preparation 13,052ms versus 13,786ms. Desktop cold menu 417ms and menu-to-preparation 1,439ms. Single-run measurements are noisy; they are not live Reddit timings. Profile includes an unused reference PNG subsequently moved out of public.

Mirror graphics now redraw only when room surfaces or depth partition membership change; moving reflection and anomaly updates remain live. An initial ten-second hardware-accelerated Chrome test on Intel HD 620, mobile viewport, 4x CPU slowdown recorded 443 frames: frame p95 33.5ms, zero gaps over 50ms, scene-update p95 7.9ms. SwiftShader runs were severely rendering-bound and are retained separately; they cannot diagnose Android. The reported mobile choppiness cannot honestly be attributed solely to the user's device. A follow-up alternating-direction walk captured 483 frames (p95 33.6ms), with one frame above 50ms and no scene-update calls above 50ms. Real Android tracing remains necessary.

Interpreter regression: 144/144 positives, 0/216 negative acceptances, zero absent/unobserved acceptance across all 48 anomalies. The separate Phase 6.1 fresh corpus remains weak (16/48 positives, 3/48 false acceptances); this assignment does not claim to solve that earlier generalization limitation.

## Validation and integration

Required checks: types, lint, unit tests, build, changed-file Prettier, production browser E2E, controls, startup profile, rotation stress and shared replay diagnostics. Last complete unit run: 137 passing tests. Existing large Phaser bundle warning is retained; no thresholds were raised. The invalid GitHub Actions `parallel` step was replaced with four valid sequential checks.

Branch audit: prior interpreter refinement was integrated via squash c6e726d (#13); room/audio polish via 39a1e76. The older feature branch has different commit ancestry but its intended work is already included; it must not be blindly remerged over the later shared-game architecture. Dependency-update branches are outside scope.

## Manual Reddit verification

From PowerShell:

```powershell
Set-Location -LiteralPath 'C:\dev\Something isoff'
.\dev-local.ps1
```

Use only the Something isoff URL printed after Playtest ready. In r/something_isoff_dev use **Create / Recover Daily Mystery**, open that official post, complete an official investigation and explicitly confirm Share to Comments. Verify the Reddit comment is authored by the player beneath that day's score parent. Test a second ordinary account, cross-device Continue and Android movement. Public user-attributed actions may require Reddit approval.

Deployment and remote main hashes are recorded in the final delivery message after CLI/Git verification; they are not assumed by this document.
