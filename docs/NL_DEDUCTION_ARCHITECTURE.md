# Natural-Language Deduction & Phase 4.2 Architecture

## Overview

Phase 4.1, 4.1.1, and 4.2 implement a spoiler-free natural-language deduction system evaluated through a modular **hybrid deterministic + AI-ready pipeline** paired with **independent gameplay evidence verification**, a **48-anomaly Knowledge Base** (`A01`–`A48`, see [ANOMALY_CATALOGUE.md](ANOMALY_CATALOGUE.md)), compatibility-checked seeded scenario generation, unlimited `"Look around"` preparation, `3 × (150s + 30s)` reality windows, balanced `score-v2` provisional scoring, and a scrollable investigation review.

## Core Modules

1. **Normalization & Contextual Resolution (`src/client/core/textNormalization.ts`)**
   - NFKC canonicalization, control/zero-width character stripping, max `300`-character limit (`MAX_REPORT_LENGTH`), prompt-injection detection, contraction expansion preserving explicit negations (`wasn't -> was not`, `its -> it is`), domain aliases, conservative typo correction (including `wardrope/wadrope -> wardrobe`, `duplictes -> duplicates`, `minature -> miniature`, `blnket -> blanket`, `streched -> stretched`, `timstamp -> timestamp`), and `resolveContextualPronouns()`.

2. **Semantic Concept & Relation Extraction (`src/client/core/semanticConcepts.ts`)**
   - Uses `selectedObjectId` context as implicit default subject when players omit repeating the selected object's name.
   - Extracts subject tags (`bed_subject`, `desk_subject`, `mirror_subject`, etc.), relational behaviors across all 48 anomalies (`A01`–`A48`), clause-scoped negations (`but`, `yet`, `however`, `although`, coordinated contrast clauses), direct contradictions, and scoped multi-claim anti-shotgun detection.

3. **Versioned Knowledge Base (`src/client/core/anomalyKnowledgeBase.ts`)**
   - Stores authored definitions (`ANOMALY_KNOWLEDGE_VERSION = 'kb-v1.0'`) for all **48 anomalies (`A01`–`A48`)**, separating canonical behaviors, grounded player explanations, observable evidence criteria, full/partial rules with symptom tags, and disconfirming / wrong-behavior concepts. Never leaked during active exploration or inside object inspection text (`describeObjectState` remains strictly neutral and observational).

4. **Hybrid Routing & Evaluator (`ruleBasedEvaluator.ts`, `semanticEvaluator.ts`, `hybridDeductionEvaluator.ts`)**
   - Evaluator version: `nl-eval-v2`.
   - Categorizes submissions into explicit routing buckets (`clear_match`, `clear_rejection`, `potentially_meaningful_unmatched`, `ambiguous`, `gibberish_or_abusive`) and returns concrete, non-generic player explanations (`too_vague`, `not_in_reality`, `incorrect_interpretation`, `insufficient_evidence`, `unrecognizable`, `contradicted`, `duplicate`).
   - Distinguishes active clock-reversal evidence (`active: true`) from completed time-infection reverts (`observable: true`) and aggregates distinct `A12` partial symptoms (`clock-backward`, `auto-revert:wardrobe`, `auto-revert:lamp`) without duplicate inflation.

5. **Optional Server-Side AI Fallback Boundary (`aiEvaluationProvider.ts`, `src/server/routes/api.ts`)**
   - **Endpoint:** `POST /api/evaluate-deduction` (server-side only; zero client API keys).
   - **Default State:** **Disabled by default (`configured: false`)**. When Devvit `@devvit/settings` (`aiEvaluationEnabled = true` and `aiApiKey` via `devvit secret set`) are not configured, the client uses `NullAiEvaluationProvider` cleanly with zero external network calls and zero automatic billing charges.
   - **Supported Providers (Optional Opt-In):** Google Gemini (`generativelanguage.googleapis.com`, e.g., `gemini-2.5-flash` / `gemini-2.0-flash` / `gemini-2.5-flash-lite`) or OpenAI (`api.openai.com`, e.g., `gpt-4.1-mini` / `gpt-4o-mini`), strictly schema-validated and non-penalising (`technical_failure`) if unavailable or rate-limited.
   - **Estimated Cost Profile:** At standard token prices (~400 input + ~120 output tokens per ambiguous/unmatched fallback call, invoked only when deterministic evaluation returns `needsAiAssistance = true` — under ~1–2 calls per player session), 1,000 daily sessions (~1,500 fallback calls) cost well under ~\$0.30/day on Gemini Flash / GPT-4.1-mini tiers.

## Timing, Randomisation & Scoring (`src/shared/challenge.ts`, `scenarioGenerator.ts`, `src/shared/scoring.ts`)

- **Look around Preparation:** Unlimited untimed baseline exploration (`orientationRemainingSeconds: null`) with `[Begin]` button; clearing preparation records before Reality `01` starts while keeping character position safe inside walkable bounds.
- **Investigation:** **`150s`** per reality (`R1`–`R3`), plus optional early submission.
- **Finalisation (`finalizing_deductions`):** `30s` window once exploration ends (max timed investigation + finalisation duration: **`9m 00s`** across 3 realities). Character movement, interactions, inspection, zoom, fictional clock, and anomaly simulation freeze against captured evidence while preserving active `<textarea>` drafts.
- **Randomisation:** `generateStandardInvestigationManifest`, `generateRandomPracticeManifest`, and `generateDailySessionManifest` enforce `areAnomaliesCompatible()`, zero cross-reality duplicates, max `1` stable reality per 3-reality run, and budget `<= maxDeductionsPerReality`. Verified across `1,000` daily seeds: all `48` anomalies reachable (`89–143` placements each, `17.9%` stable session rate, `0` conflicts).
- **Provisional Scoring (`score-v2`, `0..1000`):** Full anomaly discovery / confirmed compound / correct stable claim = `+100`; partial compound = `+50` (capped at `50` partial or `100` max per compound anomaly); incorrect / insufficient evidence / wrong stable claim = **`-20`**; duplicates & missed = `0`.

## Phase 5 Preparation

- Future Phase 5 server-side daily manifests, Redis persistence, and authoritative verification will inherit `RULES_VERSION_PHASE_4 = '0.4.2'`, `ANOMALY_REGISTRY_VERSION = 'reg-v2.0'`, `GENERATOR_VERSION = 'gen-v1.0'`, `SCORE_RULES_VERSION = 'score-v2'`, `EVALUATOR_VERSION = 'nl-eval-v2'`, `DailyChallengeIdentity` (`src/shared/challenge.ts`), unlimited `"Look around"` prep + `3 × (150s + 30s)`, and optional `/api/evaluate-deduction`.
