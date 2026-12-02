# Phase 5 integration requirements (not implemented)

- Persist UTC challenge identities, versioned manifests and authoritative session/evidence state on the Devvit server. Regenerate with identical seed, versions and previous-day IDs; do not trust a client-submitted active anomaly list.
- Pin rules `0.4.3.0`, generator `gen-v2.0`, registry `reg-v3.0`, evaluator `nl-eval-v3`, knowledge `kb-v2.0` and `score-v2`. Define migrations before accepting older in-flight sessions whose A11/A46/A47/A48 meanings differ.
- Preserve seven reports per reality, three realities, five-anomaly budget, compound credit cap and pending technical failures. Recover drafts and locked evidence across reloads only after authoritative persistence exists.
- Choose and document ranked timing: unlimited preparation, paused Menu/Reports/writing, active-time investigation and final 30-second wall-clock deadline have different fairness consequences. Enforce the chosen timing policy on the server, including background/disconnection and resumed sessions. Do not rank local wall-clock duration blindly.
- Keep local interpreter and optional external interpretation independent of scoring/evidence. Current frozen synthetic benchmark misses 95% acceptance / under-2% false-positive targets; obtain independent human reports before claiming competitive fairness. Keep billing/tester/provider policy explicit.
- No database, Redis persistence, ranking, matchmaking, pushable furniture or public deployment was added by this refinement.
