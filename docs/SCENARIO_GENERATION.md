# Scenario generation and timing

The pure 48-entry generator uses `gen-v2.0`, `reg-v3.0` and rules `0.4.3.0`. Standard Play creates a fresh entropy-backed seed per click. Daily construction remains deterministic from the supplied UTC identity, seed, versions and previous-day IDs; persistence and authority remain Phase 5 work.

Every reality prepares `normalReality(scenario)` with zero anomaly instances and unlimited time. Begin retains normal object state, player position and clock continuity, clears evidence/action counters and activates the authored scenario. Layout remains the authored bedroom.

| Phase                          | Timing                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Preparation                    | Unlimited; no reports, stable declaration or Submit                                                     |
| Investigation                  | 150 seconds of active simulation time                                                                   |
| Ordinary inspection            | World and countdown continue                                                                            |
| Menu, Reports, writing/editing | World, movement, camera, evidence, tweens and investigation countdown frozen; world obscured            |
| Finalization                   | World permanently locked; 30 wall-clock seconds continue through all menus, writing and background gaps |
| Hidden document                | Investigation pauses; finalization catches up from monotonic elapsed time on return                     |

Seven report slots are independent of the five-anomaly/report-cost generation budget. A12 remains one compound anomaly, capped at 100 points. Non-stable desired counts 1-5 have weights 10%, 22%, 30%, 24%, 14%; compatibility and discovery constraints may reduce selection. Total estimated discovery time is capped at 115 seconds within 150 active seconds, with at most two subtle/slow anomalies. Stable probability remains 18% per session with at most one stable reality. IDs never repeat within a three-reality session. An exhausted pool produces an empty valid selection rather than ignoring exclusions.

Previous-day IDs receive lower candidate weights, not a global ban. This is deterministic and needs no player-specific history. Existing allowed timing/visual variants remain seed-derived; optional choices must preserve clue meaning, reachability and evidence. There is no random layout or arbitrary physics jitter.

## Before/after production-pipeline audit

10,000 seeds and 3,650 consecutive UTC dates (starting 2027-01-01) were passed through actual generator code. Temporary instrumentation counts candidate exclusions, compatibility/discovery rejection and fallbacks; it does not replace selection logic. All 48 IDs are reachable, within-session repeats and observed fallbacks are zero. Raw per-ID, object/category, reality-slot, pair, recurrence and rejection data: [baseline](benchmarks/refinement/generation-baseline.json), [current](benchmarks/refinement/generation-final.json).

| Anomalies | Before, 30,000 realities | After, 30,000 realities |
| --------- | -----------------------: | ----------------------: |
| 0         |                    1,763 |                   1,792 |
| 1         |                    5,126 |                   2,788 |
| 2         |                   15,261 |                   6,264 |
| 3         |                    7,850 |                   8,412 |
| 4         |                        0 |                   6,841 |
| 5         |                        0 |                   3,903 |

Unique non-stable combinations increase from 7,013 to 17,859. Adjacent identical scenarios fall from 86 to 18 in the synthetic run and 13 to 4 in the daily sequence. More anomalies necessarily increase shared IDs across neighboring sessions: mean overlap rises 0.724 to 1.629 (fresh seeds), 0.298 to 0.671 (previous-day weighted daily sequence). This does **not** support claiming every form of repetition decreased. Estimated discovery p95 rises 75 to 106 seconds, maximum 106 to 115; these authored estimates need human mobile validation.

Sixteen actual Play starts, with a reload halfway, had unique manifest IDs and clean preparation before and after changes. No seed-reuse root cause was found. The earlier small count range and compatibility constraints limited combinations; the old fallback could also ignore exclusions for an exhausted custom pool, although neither 10k baseline run reached it.

Future ranked timing must explicitly decide how unlimited prep/writing/menu pauses affect fairness and enforce its chosen policy on the server. Local time cannot establish a competitive wall-clock result.

## Historical Phase 4.2.1 measurement (superseded limits)

Measured over seeds `phase421-audit-0` through `phase421-audit-999`:

| Actual anomaly count | Realities | Share of 3,000 |
| -------------------- | --------: | -------------: |
| 0                    |       170 |          5.67% |
| 1                    |       534 |         17.80% |
| 2                    |     1,495 |         49.83% |
| 3                    |       801 |         26.70% |

170/1,000 sessions contained a stable reality. All 48 anomalies were selected; the observed maximum was three anomalies and five available reports. The existing 1,000-seed tests separately check compatibility, expected discovery time, no repeats and validation. Reproduce the audit with `node --experimental-strip-types tools/benchmark-phase421.mjs` on Node 24; see [raw measurements](phase421-benchmark.json).
