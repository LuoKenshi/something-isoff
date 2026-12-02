# Optional private OpenAI evaluation

The adapter is implemented and tested with mocked HTTP and Redis. **No live provider call has been made, no credential has been read, and no paid usage has been enabled.** The remaining live blockers are an owner-approved API project/key, model access, Reddit fetch approval, consenting tester IDs, and the privacy/age-suitability review below. Ordinary play continues with deterministic evaluation.

## Provider choice and scope

OpenAI is one of Reddit's permitted AI providers. Gemini's current API terms prohibit applications directed toward or likely to be accessed by under-18s, making it unsuitable for the intended broader Reddit audience. See [Reddit fetch policy](https://developers.reddit.com/docs/capabilities/server/http-fetch-policy) and [Gemini API terms](https://aistudio.google.com/docs/terms).

The configurable default is `gpt-6.1-terra`, using the Responses API, strict JSON Schema, `reasoning.effort: none`, `store: false`, and at most 700 output tokens. Its published support and pricing were checked on 2026-11-30; access and classification quality have **not** been verified on an account. Use a model supporting those parameters if changing the setting. See [model documentation](https://developers.openai.com/api/docs/models/gpt-6.1-terra) and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Only ambiguous or meaningful unmatched reports from a **completed standard session** use AI. No calls happen while typing, during preparation/exploration, between realities, or in tutorial/practice. No daily ranked persistence is implemented.

## Configure securely, after approval

1. Keep `aiEvaluationEnabled=false` while setting up. Run Node 24 and verify `npx.cmd devvit whoami` identifies the app owner/collaborator.
2. In an approved OpenAI API project, restrict the key's permissions, set a small project budget and usage alerts, and verify access to the chosen model. Do not place a key in client code, a `VITE_` variable, a committed file, screenshots, or chat.
3. The repository declares `api.openai.com` in `devvit.json`. The app's **Fetch Domains** README section explains its use. Obtain Reddit's required fetch approval; declaring the domain is not proof it has been approved.
4. Register the changed app configuration through the normal **private** upload/playtest workflow when ready. No upload or publish was performed for this milestone.
5. Configure the global Devvit settings declared in `devvit.json`. The installed CLI supports `npx.cmd devvit settings set aiApiKey`, which prompts for the value; use a private, non-recorded terminal and check the CLI's input visibility before entering it. Prefer the app's secure settings UI where available. Never put the key as a command-line argument or run settings-list commands in shared logs. The declaration uses `isSecret: true`; the server reads it via `settings.get`.
6. Set `aiModel` to the verified supported model and `aiTestUserIds` to the comma-separated Reddit user IDs of approved, consenting testers. These are IDs such as the `t2_...` identifier, not usernames. The server additionally requires an authenticated Reddit user, a post context, and `r/something_isoff_dev`.
7. Complete the review below, then set `aiSafetyReviewed=true`. Only after explicit authorization to incur API charges set `aiEvaluationEnabled=true`. Neither flag is enabled in this repository.
8. Play a complete standard session with a meaningful unfamiliar report. Inspect results and provider project usage without logging player text. Confirm one successful request, the evidence gate, an induced outage, and Retry. Wait at least 20 seconds before retrying a busy request. Re-disable the feature after the controlled test.

An unavailable policy endpoint defaults to deterministic mode before any AI requests. Once a provider attempt fails, that report stays pending; a later disabled policy does not convert it into an incorrect finding. Reloading or leaving the session loses its local drafts/retry state.

## Privacy and younger players

This is a narrow classifier of fictional room observations, not an open-ended chatbot. It has no tools, conversation history, personal advice, or generated player-facing explanations. Reports have a privacy notice. The server blocks obvious emails, URLs, user handles, long phone-like numbers and common personal-data introductions. That filter is deliberately conservative and **cannot detect all personal information**.

The outbound payload contains only sanitized report text, selected/related object IDs and server-authored possible interpretations. It excludes Reddit identity, post/subreddit identifiers, IP addresses, active anomalies, evidence, scores and histories. Locally, Redis uses a hashed user ID and a hashed request key, caching only the validated interpretation for 24 hours. Budget counters expire after two days. No reports, prompts, raw provider bodies or credential-bearing errors are logged by this adapter.

`store:false` is **not** Zero Data Retention. OpenAI's default abuse-monitoring retention can be up to 30 days; account-specific controls must be reviewed. See [data controls](https://developers.openai.com/api/docs/guides/your-data).

Before broader or under-18 availability, the owner must review disclosure, consent/age handling, provider agreements, content safeguards, incident reporting and monitoring, and appropriate model selection. OpenAI's under-18 guidance includes additional protections and restrictions on processing children's personal data without suitable retention controls. The current allowlist and review flag restrict this to approved tests; they are not age verification or a claim of legal compliance. Do not enable unrestricted younger-player access on this implementation. See [under-18 guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance).

## Boundaries and cost controls

| Control     | Implementation                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request     | 2,048-byte HTTP body; 3–300-character report; up to three related objects; exact allowed fields                                                     |
| Candidates  | Built from the shared authored knowledge base on the server; no client criteria or solutions accepted                                               |
| Output      | Exact six-field schema; known anomaly/deduction pair; matching credit type; finite confidence; matches require >=0.8; consistent contradiction flag |
| Timeout     | 12 seconds upstream; 15 seconds client; no automatic retry                                                                                          |
| Budget      | 15 attempts per tester per UTC day; 100 attempts per installation per UTC day; failures consume budget                                              |
| Concurrency | Five global slots with 20-second leases; identical in-flight requests deduplicated for 20 seconds                                                   |
| Cache       | Successful interpretations scoped to tester, model and request; 24-hour TTL                                                                         |
| Pending     | Timeout, invalid output, busy/budget error or provider outage earns no incorrect-report penalty; final metrics hidden until resolved                |

Leases intentionally expire rather than being released, bounding bursts even after a worker crashes. This can produce a temporary busy response after a fast request. Retry is user initiated and successful local interpretations are reused. The Redis scope is the test installation; these are not account-wide billing caps.

Illustrative costs, **not measured usage**: at published uncached rates of $1/M input and $5/M output tokens, 2,000 input + 150 output tokens is approximately **$0.00275 per call**. A room-wide definition set assumed at 6,000 input + 700 output tokens is approximately **$0.0095 per call**. At 100 calls/day those assumptions yield $0.275–$0.95/day, or $8.25–$28.50 over 30 days. Token counts, cache fees, taxes and future prices can differ; the code caps payload characters, not a dollar amount. Configure provider-side controls too. See [pricing](https://developers.openai.com/api/docs/models/gpt-6.1-terra).

## Phase 5 boundary

`completedSession:true` is a client claim, not an authoritative server session lock. The server performs authentication and tightly restricts testers, but cannot prove a player actually finished. Interpretation is safe for this private, unranked phase only. Before ranked/public AI, replace that claim with server-owned session/report IDs, authoritative completion and evidence validation, server-computed scores, durable idempotency and retries, reviewed retention/deletion, and broader abuse controls. AI must never decide whether an anomaly occurred.

## Local interpreter refinement

The default interpreter now uses Compromise, a curated WordNet derivative and conservative SymSpell locally. These require no API credentials or external calls. The 48-entry knowledge base is `kb-v2.0` and evaluator is `nl-eval-v3`; four former log anomalies now describe physical room clues. Provider policy, approved-tester gating, post-completion boundary and pending/non-penalizing failure behavior are unchanged. No live provider or billing was enabled for the refinement tests. NLP.js was rejected after isolated measurement and is not a runtime dependency. See [measured language limitations](INTERPRETER_REFINEMENT_REPORT.md).
