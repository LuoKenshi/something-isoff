# Phase 4.2.1 implementation and verification

The fairness changes, visual corrections, exact human-language regressions and optional OpenAI adapter are implemented. Live AI remains disabled and unverified; broader natural-language accuracy still has documented limits. Phase 5, public deployment and release tagging were not performed. The owner explicitly authorized merging this work into `main`, overriding the attachment's no-merge instruction.

## Preparation and investigation

Every standard reality now enters unlimited normal preparation. `normalReality` retains the scenario seed and ordinary initial state while stripping anomaly instances. Begin starts that reality's 150-second investigation, preserves ordinary interactions and clock continuity, and clears preparation-specific interaction/evidence counters and logs. Existing reports remain locked across shifts. Tutorial/practice and explicitly preparation-free test manifests retain their intended behavior.

The same authored bedroom geometry is used throughout. This does not introduce random furniture layouts. The [48-row audit](BASELINE_AUDIT.md) records each normal counterpart, anomaly, comparison and evidence requirement. All 48 have anomaly-free preparation coverage; this is a source/engine audit, not 48 separate physical-device playtests.

Opening or editing an actual report freezes the investigation countdown, movement, camera transition, world/anomaly simulation, evidence accumulation, reflection, dynamic visuals and scene tweens. The opaque DOM editor hides the world. Save/cancel resumes safely, including overlapping visibility pauses. Ordinary inspection, log and review do not pause time. The 30-second finalization window continues even while typing, with evidence already locked. Unlimited preparation and writing mean elapsed wall time can exceed nine minutes.

## Five reports and generation

The shared limit is five saved reports per reality. Editing and deletion still work at capacity; a sixth save is rejected. The generator's independent maximum remains three anomalies/report-cost units, with compound and compatibility constraints preserved.

In 1,000 seeded sessions: 170 stable realities, 534 with one anomaly, 1,495 with two, and 801 with three. All 48 anomalies appeared. There were 170 sessions with a stable slot, at most one per session. See [generator policy and measured distribution](SCENARIO_GENERATION.md).

## Visual corrections

Wardrobes use shared shirt/neckline/sleeve, trouser-leg, hanger, rail and folded-fabric silhouettes in the world and inspection preview. A27 changes recognizable contents; A28 removes supports, adds separated shadows and uses a bounded four-frame floating motion. Inspection previews now refresh wardrobe and other environmental changes while open, including the transition from preparation to investigation.

The ordinary Room Camera channel shows the full bedroom, a bounded moving player marker, lamp and wardrobe state. A17 freezes an earlier state. A18 uses the same framing and removes only the selected furniture item from the broadcast; the real room retains it. The desk omission no longer also removes the chair. Normal pillow notes stay fixed; ordinary notebook pages have different authored text.

Screenshots: [mobile wardrobe baseline](screenshots/phase421/preparation-390x844.png), [floating clothes](screenshots/phase421/wardrobe-floating.png), [changing clothes](screenshots/phase421/wardrobe-changing.png), [normal TV](screenshots/phase421/tv-normal.png), [A18 TV](screenshots/phase421/tv-missing-furniture.png).

## Language root causes and exact regressions

| Human report                              | Root cause / corrected outcome                                                                                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notebook displaced itself`               | Notebook was missing from the desk-items subject concepts; displacement was not recognized. Now full A09 credit with recorded evidence.                           |
| `notebook and mug keep switchingd places` | Conservative typo correction and swapping language were missing. Now recognized; duplicate if A09 was already reported.                                           |
| `there are 3 duplicate mugs`              | The plural/duplicate behavior did not satisfy the desk subject requirement. Selected Desk & Items now supplies context; full A42 credit with evidence.            |
| `a note under the pillow saying Not yet`  | An incomplete observation received a misleading generic denial. It now explains that the changing message was the unusual part, without awarding full A08 credit. |
| `strange blueish objects in the wardrope` | Vague appearance is not a distinctive anomaly. It remains uncredited; the normal clothing is now recognizable.                                                    |

Equivalent A09 descriptions do not need to name the look-away trigger. The independent evidence gate still rejects an accurate description if the anomaly was absent or not observed. Contradictions, wrong objects, vague claims, duplicates and compound-only symptoms retain separate handling. A12 full credit still needs the causal relationship; distinct symptoms cannot multiply its maximum credit.

## Measurements and limitations

The existing automated corpora and regressions pass. An additional audit, reproducible with `node --experimental-strip-types tools/benchmark-phase421.mjs`, reports:

| Measure                                                |                                                       Result |
| ------------------------------------------------------ | -----------------------------------------------------------: |
| Authored KB positive examples                          |                                  143 / 144 accepted (99.31%) |
| Authored negative false positives                      |                                                      0 / 105 |
| Accepted without active reality / required observation |                                        0 / 144 in each check |
| Newly authored paraphrases, one per anomaly            |                                    27 / 48 accepted (56.25%) |
| Missed paraphrases eligible for AI                     |                                                      20 / 21 |
| Deterministic median / p95 on the recorded run         |                                         about 0.49 / 1.11 ms |
| Maximum measured sample                                | about 66.87 ms, including runtime scheduling/startup effects |
| Live hybrid accuracy, latency, tokens, cost            |                                             **Not measured** |

The audit sentences were frozen before the first run and were not added as matching rules. The audit exposed a general routing error: power-action descriptions containing “off” were classified as vague. Fixing that routing increased AI eligibility from 18 to 20 misses without changing the 27 accepted sentences. Both [initial](phase421-benchmark-initial.json) and [final](phase421-benchmark.json) results are retained.

The remaining confidently wrong A30 interpretation is confused with A06; one authored A07 positive also misses. These measurements are an authored audit, not an independent human study, and do not establish broad 95% language accuracy. With AI disabled, unfamiliar valid descriptions can still be rejected. Live provider testing and a new human corpus remain necessary before claiming that broader quality target.

## Score-v2 verification

Weights are unchanged: +100 full/correct stable/confirmed compound, +50 partial, -20 incorrect/insufficient evidence/wrong stable, zero duplicate and missed penalties. Technical failures are excluded from penalties and accuracy. Compounds stay capped at one full anomaly; accepted-report counts and unique discoveries remain separate.

The disclosed latest totals reproduce **50 − 6×20 = −70 raw points**, clamped to **0/1000**, and **1/7 ≈ 14% accuracy**.

A regression also checks an explicitly hypothetical correction: assuming eight opportunities, observed A09/A42, the second A09 report becoming a duplicate, the A12 partial retained and three other rejections unchanged, raw points become 190, normalized score 238/1000, accuracy 50%, accepted findings three, incorrect three and missed five. **This is not a reconstructed historical score**: the original seed and complete evidence were not supplied.

## Optional AI implementation

The pure language modules moved to `src/shared/evaluation`; client compatibility exports preserve existing imports. The Hono adapter uses the current configurable OpenAI model, strict structured output and server-authored candidate definitions. It never sends active anomalies/evidence or lets AI decide whether something happened. Local completed-session evaluation reuses the locked snapshots and existing duplicate/compound/scoring pipeline.

The endpoint requires Reddit authentication/post context, the development subreddit, an explicit tester allowlist, a secret server setting and two disabled-by-default enable/review flags. It validates body/text/object limits, rejects client criteria and obvious personal details, limits daily attempts and concurrency, deduplicates requests and caches validated interpretations. Invalid or low-confidence matches, timeouts, outages and budget failures stay pending. Results hide final metrics and offer Retry; successful interpretations are reused. Reset invalidates late replies.

The browser mock verifies no calls during play, a pending screen after a failed completion request, and successful retry. It does not verify live OpenAI or live Devvit Redis. [Pending-screen screenshot](screenshots/phase421/ai-pending-mobile.png).

Read [secure configuration, provider choice, younger-player review, retention and cost estimates](AI_EVALUATION_SETUP.md). OpenAI is selected because Reddit allows it and Gemini's current API terms conflict with intended under-18 availability. No paid request or secret access occurred. Public/younger-player enablement remains blocked on review; a regex filter and tester flag are not age assurance or a compliance certification.

## Validation

- Node 24.18.0: type checks, ESLint, **92 tests across 20 suites**, and production client/server build pass.
- Tests include all 48 anomaly engines, legacy corpora, exact human failures, repeated preparation, writing/visibility/finalization timing, compound/duplicate caps, 1,000-seed constraints, normal/live TV comparison, mocked Responses/schema errors, privacy/request limits, authorization, budgets, cache/dedupe and completed-session retry/reset safety.
- Changed files are formatted. A repository-wide source Prettier check also exposed 65 pre-existing formatting warnings; broad unrelated reformatting was intentionally excluded. Type/lint/unit/build are the CI gates.
- Four complete browser sessions at **1280×800, 780×640, 390×844 and 844×390** passed with no page errors. They exercised all three preparations, preserved ordinary state, real Begin button clicks, ordinary-inspection timing, native report save/edit, fifth/sixth capacity, deletion, typing isolation, exact timer/world freeze, resize preservation, finalization and bounded scrollable results.
- The browser harness uses real Phaser scenes and DOM, fixed fixture scenarios and accelerated timer completion. Deletion and some setup use scene/core methods. It uses Chromium software WebGL, not physical phones or Reddit's embedded WebView. Synthetic test scores are not player quality measurements.
- A separate browser pass checks mocked AI pending/retry and normal/A18 TV plus A27/A28 wardrobe rendering. Visual inspection caught and corrected the stale wardrobe preview.

[Browser result data](screenshots/phase421/browser-results.json), [portrait report](screenshots/phase421/writing-390x844.png), [landscape report](screenshots/phase421/writing-844x390.png), [portrait results](screenshots/phase421/results-390x844.png), [scrollable review](screenshots/phase421/review-390x844.png). Landscape report content scrolls to reach its actions.

## Files and Git history

Main implementation groups:

- `src/client/core`: normal reality, session lifecycle, evidence preservation, report limit integration, engine baseline channels/notes and regression tests.
- `src/client/render`, `src/client/ui`, `BedroomScene.ts`, `game.css`: clothing, live TV, input/world pause, opaque editor, responsive results and pending/retry presentation.
- `src/shared/evaluation`: reusable knowledge, normalization, semantics, strict AI output validation and independent evidence mapping; client modules re-export these.
- `src/client/services/evaluation.ts`, `src/server/routes/evaluation.ts`, `src/server/core/evaluationEndpoint.ts`, `openaiEvaluation.ts`: policy, authenticated private endpoint, rate/cache controls and Responses adapter.
- `devvit.json`, `eslint.config.js`: declared server settings/domain and server-test lint project coverage.
- `tools/benchmark-phase421.mjs`, `tools/browser`, `docs`: reproducible audit, local harness, screenshots, setup and limitations. No new production dependency was added.

Validated implementation commits on `feat/phase-4-2-expanded-reality`:

1. `43bca1f` — preparation per reality and writing pause.
2. `08e6c61` — baseline broadcasts and recognizable clothing.
3. `f10fbfb` — human desk-report regressions and incomplete-observation feedback.
4. `b05a2b3` — gated OpenAI interpretation, shared language modules and completed-session retry.

The final integration commit adds the live inspection correction, final score regression, documentation, benchmark and browser artifacts. The branch is merged to `main` only after final checks, under the owner's explicit instruction; use `git log --oneline -8` for its commit and merge IDs. No force push or history rewrite is needed.

## Exact manual playtest

1. Switch to the completed branch or merged `main`, pull, use Node 24.18.0, then run `npm.cmd ci` if dependencies are not installed. Verify `node --version`.
2. Run `npm.cmd run test:types`, `npm.cmd run lint`, `npm.cmd run test:unit`, and `npm.cmd run build`. In this workspace, the verified explicit form is `fnm exec --using 24.18.0 npm.cmd run <script>`.
3. Authenticate with `npx.cmd devvit whoami` and run `npm.cmd run dev`. Open the CLI's playtest link in `r/something_isoff_dev`; use the inline feed card to expand the game. This requires app access and a registered Devvit app. No public publish is required.
4. Start a standard three-reality session. In each Look around, wait as long as desired; operate the wardrobe/lamp/TV and inspect the full Room Camera channel. Press Begin and verify the ordinary states persist and only then the timer starts.
5. Inspect an object and watch time continue. Open Report, type slowly, move focus and rotate the phone. Confirm the world is hidden, time pauses and text survives. Save/cancel and confirm time resumes. Save five reports, reject a sixth, then edit/delete at capacity.
6. Let the investigation reach finalization. Keep typing; its 30-second timer must continue and advance to the next unlimited preparation. Finish all three and scroll each review on desktop, portrait and landscape.
7. From **Practice Mode**, use the single-anomaly arrows and **Practice Selected**. For A09, inspect desk items, look away until they rearrange, then submit the two exact desk reports. For A42, observe duplicate mugs before submitting its exact report. For A08, lift/replace the pillow repeatedly and compare note messages. Verify the vague blue-clothing report does not earn credit.
8. In A18 practice, turn on the TV and select Room Camera; compare the missing furniture with the real room. Check A27 and A28 wardrobe contents in both the room and enlarged inspection. Test A12 partial/full/duplicate reports and a stable session.
9. Keep AI disabled for ordinary testing. Follow the separate [approved private AI setup](AI_EVALUATION_SETUP.md) only when authorized. Physical iOS/Android keyboards, app-background/resume and Reddit embedding still need owner testing.

Optional local browser reproduction: install Playwright only into ignored temporary storage with `npm.cmd install --prefix tmp/browser --no-save playwright`, install its Chromium if needed, run `npx.cmd vite --config tools/browser/vite.config.mjs`, then `node tools/browser/phase421.cjs` and `node tools/browser/ai-and-visuals.cjs` in another terminal. `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_PATH` can point to existing installations. This harness contains no production debug hook and mocks API policy/provider responses.

Do not proceed to Phase 5 until the owner has manually tested and approved this milestone.
