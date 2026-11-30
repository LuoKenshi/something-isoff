# Scenario generation and timing

The pure seeded generator selects compatible anomalies from the existing 48-entry registry. Daily-manifest construction remains deterministic for its supplied seed/identity; authoritative UTC daily storage and ranking remain Phase 5 work.

Each standard investigation has three realities. Each reality first loads `normalReality(scenario)`, preserving its seed and initial ordinary object overrides while removing anomaly instances. It waits indefinitely for **Begin**. The scene preserves ordinary object state, player position and clock continuity at Begin, while clearing preparation interaction/evidence counters and preparation log records. Reality shifts use a fresh normal counterpart for the next scenario. The bedroom geometry remains the authored layout; this milestone does not add random room layouts.

| Phase                            | Timer and world                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look around                      | Unlimited; ordinary interactions and normal clock work; no anomaly instances or reports                                                                   |
| Investigation                    | 150 seconds of active investigation time                                                                                                                  |
| Writing/editing report           | Investigation countdown, movement, camera stepping, anomaly simulation/evidence, dynamic visuals, mirror and tweens freeze; opaque editor hides the world |
| Ordinary inspection, log, review | Countdown continues; these are not writing pauses                                                                                                         |
| Finalization                     | World locked; 30-second countdown continues even in the editor                                                                                            |
| Hidden document                  | Existing visibility pause retained; overlaps writing safely                                                                                               |

Writing pauses affect wall-clock session length. Future ranked timing must explicitly adopt or revise this policy and verify time on the server, rather than ranking local wall-clock duration as if every session were equal.

Five is the **report limit**, not the anomaly target. Generation retains its separate maximum anomaly/report-cost budget of three, compatibility rules, discovery-time budget and no-repeat rules. Target non-stable counts are weighted 18% one, 54% two, 28% three; exclusions, compound cost and compatibility can reduce the final selection. A12 is one compound anomaly even when its multiple symptom reports contribute to its capped credit.

The stable-reality chance is 18% **per session**, with at most one stable slot. It is not an 18% probability independently for each reality.

Measured over seeds `phase421-audit-0` through `phase421-audit-999`:

| Actual anomaly count | Realities | Share of 3,000 |
| -------------------- | --------: | -------------: |
| 0                    |       170 |          5.67% |
| 1                    |       534 |         17.80% |
| 2                    |     1,495 |         49.83% |
| 3                    |       801 |         26.70% |

170/1,000 sessions contained a stable reality. All 48 anomalies were selected; the observed maximum was three anomalies and five available reports. The existing 1,000-seed tests separately check compatibility, expected discovery time, no repeats and validation. Reproduce the audit with `node --experimental-strip-types tools/benchmark-phase421.mjs` on Node 24; see [raw measurements](phase421-benchmark.json).
