# Natural-language deduction: interpreter refinement

The pure language modules and authored 48-anomaly knowledge base now live in `src/shared/evaluation/`. Existing `src/client/core/` import paths re-export them. Both client and server use the same definitions without importing Phaser, DOM or server APIs into shared code.

## Pipeline

1. Normalize up to 300 characters, preserve negation, correct conservative typos, reject prompt injection/noise, and resolve the selected object's context.
2. Extract object/behavior concepts and evaluate authored full/partial rules. Distinctive observed behavior is sufficient for ordinary anomalies; a player need not name the trigger. A12 full credit still requires the causal time-reversal relationship.
3. Route clear matches and clear rejections deterministically. Only ambiguous or meaningful unmatched observations qualify for optional AI. Unknown switching-off descriptions are not treated as vague solely because they include the word off.
4. After the full standard session ends, query `/api/evaluation-policy`. Approved testers can send eligible observations to `POST /api/evaluate-deduction`. The server reconstructs possible interpretations; it accepts no client-authored knowledge, active anomaly list or scores.
5. Validate a strict structured interpretation and independently compare it with the locked gameplay evidence. An absent or unobserved anomaly cannot earn credit from an AI match. All explanations shown to players come from authored game text.
6. Re-run the existing duplicate/compound aggregation and score-v2 calculation. Successful interpretations are reused; technical failures remain pending and retryable within the current session. A reset invalidates late replies.

The policy check happens at completion, not on every keystroke or report edit. Disabled/unavailable policy means deterministic mode. An attempted provider evaluation that fails is never silently converted into a penalized incorrect report. Pending results hide score/accuracy and review until resolved. Leaving/reloading the local session loses pending reports; persistence is out of scope.

## Human regression fixes

- A09: notebook-only descriptions lacked the desk-items subject; displacement and the `switchingd` typo were unrecognized. The selected desk supplies context and swapping/displacement descriptions now match.
- A42: plural/extra mug descriptions lacked the required desk subject. Selected-object context and duplicate-count language now match.
- A08: finding a note is an incomplete observation of the changing-note anomaly. The explanation acknowledges the note and identifies the missing observation, instead of denying that anything happened.
- Similar descriptions of one discovery remain duplicates, contributing neither extra credit nor an incorrect-report penalty.

The exact human sentences, unseen/unobserved evidence cases and equivalent duplicates are in `phase421Regression.test.ts`. Language matching is not evidence: tests explicitly reject accurate descriptions without the required gameplay record.

## Timing, baseline and scoring

See [scenario and timing policy](SCENARIO_GENERATION.md) and the [48-anomaly baseline audit](BASELINE_AUDIT.md). Each of three realities has unlimited preparation, then 150 seconds of active investigation and a 30-second finalization window. Writing freezes the investigation and world; finalization continues. Seven report slots remain separate from the five-anomaly generation budget. Menu and nested Reports also pause investigation; finalization uses elapsed wall time. Unlimited preparation and writing mean there is no nine-minute wall-clock session cap.

Score-v2 is unchanged: +100 full discovery/correct stable/confirmed compound, +50 partial compound, -20 incorrect/insufficient-evidence/wrong stable; zero duplicate or missed penalties. Each compound remains capped at one full discovery. Accuracy excludes duplicates and technical failures; it is N/A with no evaluable submissions. Scoring is local and provisional.

## Security, configuration and measurements

[AI setup and safeguards](AI_EVALUATION_SETUP.md) describes the OpenAI-only adapter, disabled defaults, tester allowlist, request caps, leases, budgets, structured validation, privacy controls, explicit live-verification blocker, provider requirements and estimated costs. No live provider quality, latency or cost results are claimed.

[Reproducible benchmark](phase421-benchmark.json): 143/144 authored KB positives accepted, 0/105 authored negative false positives, no absent/unobserved acceptance in that corpus. A fresh 48-sentence audit accepted 27/48; 20 of 21 misses route to AI after correcting the general power-action routing bug. One A30 paraphrase is confidently confused with A06 and does not reach AI. These results are not a claim of general 95% natural-language accuracy. [Initial pre-routing-fix measurements](phase421-benchmark-initial.json) remain available. A new external human corpus and live provider evaluation are still needed.

## Phase 5 requirements

Do not treat `completedSession:true` or client evidence as authoritative. Future ranked/public service needs server-owned session/report IDs and locks, server-authenticated evidence, server scoring, durable idempotency/retries, reviewed retention/deletion and abuse controls, and an explicit fair timing policy. This milestone does not implement those systems.

## Local linguistic interpretation (`nl-eval-v3`, `kb-v2.0`)

`domainSpelling.ts` uses Mnemonist SymSpell with a small authored vocabulary and unique one-edit matches, preserving real confusables and negation. Compromise's lexical/initial POS passes annotate clauses in `structuredObservation.ts`. Build-time WordNet curation provides 15 senses, 71 lexemes and 239 forms, not an unrestricted synonym expansion. `observationConcepts.ts` derives room-specific relationships, quantities and behavior from those clauses. Shared code remains independent of Phaser, DOM and server runtimes.

An observation retains subjects/objects, actions/POS, quantity, negation, relations and player involvement. "It trades places with the mug" on Desk supplies selected-object context and an exchange relation; "I moved the chair" retains player agency rather than implying autonomous movement. "The handle switched sides without anyone moving it" denies human intervention, not object motion. Explicit unrelated object mentions still constrain scope.

Alternative candidates require complete language concepts, correct object scope, no contradiction/required negation and sufficient semantic confidence before independent evidence is considered. Exactly one supported, observable candidate can receive credit. Active anomalies never fill missing concepts. A12 retains separate partial/full causal rules and the existing compound cap.

The frozen 360-case synthetic corpus is separate from authored development/human regressions. Stage measurements and limitations are in the [refinement report](INTERPRETER_REFINEMENT_REPORT.md). Targets are not achieved; absent/unobserved credit remains zero. NLP.js was measured after the linguistic stages and rejected: 42/144 positive classifications, 39/216 false acceptances at a fixed .85 threshold, no additional safely gated successes. No classifier/model is shipped.

Reproduce with Node 24: `node tools/benchmark-language-refinement.mjs final`. Do not use individual frozen failures as a new phrase list. Obtain independent human reports for the next benchmark revision. Optional external AI can still help eligible unfamiliar descriptions, but it remains disabled by default, tester-gated and post-session only.
