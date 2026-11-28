# Natural-Language Deduction & Phase 4.1.1 Architecture

## Overview

Phase 4.1 & 4.1.1 implement a spoiler-free natural-language deduction system evaluated through a modular **hybrid deterministic + AI-ready pipeline** paired with **independent gameplay evidence verification**, balanced provisional scoring, 150-second reality windows, and a scrollable investigation review.

## Core Modules

1. **Normalization & Contextual Resolution (`src/client/core/textNormalization.ts`)**
   - NFKC canonicalization, control/zero-width character stripping, max `300`-character limit (`MAX_REPORT_LENGTH`), prompt-injection detection, contraction expansion preserving explicit negations (`wasn't -> was not`, `its -> it is`), domain aliases, conservative typo correction (including e.g. `entinty -> entity`), and `resolveContextualPronouns()` mapping pronouns (`it`, `this object`, `towards it`) safely to the player's selected subject without overriding unrelated nouns.

2. **Semantic Concept & Relation Extraction (`src/client/core/semanticConcepts.ts`)**
   - Uses `selectedObjectId` context as implicit default subject when players omit repeating the selected object's name (e.g., Wardrobe: `"it closed on its own"`, Clock: `"going backwards"`).
   - Extracts subject tags, relational behaviors (`shadow_toward_light` regardless of object-name omission or indirect wording, `shows_bedroom` + `second_figure`, `action_reverted` + `autonomous_state_revert`, `causal_link`), clause-scoped negations, direct contradictions, and multi-claim shotgun attempts.

3. **Versioned Knowledge Base (`src/client/core/anomalyKnowledgeBase.ts`)**
   - Stores authored definitions (`ANOMALY_KNOWLEDGE_VERSION = 'kb-v1.0'`) for all 12 anomalies (`A01`–`A12`), separating canonical behaviors, grounded player explanations, observable evidence criteria, full/partial rules with symptom tags, and disconfirming concepts. Never leaked during active exploration.

4. **Hybrid Routing & Evaluator (`ruleBasedEvaluator.ts`, `semanticEvaluator.ts`, `hybridDeductionEvaluator.ts`)**
   - Evaluator version: `nl-eval-v2`.
   - Categorizes submissions into five explicit routing buckets:
     1. `clear_match` (deterministic full or partial match)
     2. `clear_rejection` (contradiction, negation, too vague, wrong interpretation, cross-object mismatch, or shotgun claim)
     3. `potentially_meaningful_unmatched` (routable to AI assistance when enabled)
     4. `ambiguous` (routable to AI assistance when enabled)
     5. `gibberish_or_abusive`
   - Distinguishes active clock-reversal evidence (`active: true`) from completed time-infection reverts (`observable: true`) and aggregates distinct `A12` partial symptoms (`clock-backward`, `auto-revert:wardrobe`, `auto-revert:lamp`) without duplicate inflation or rejecting newly discovered symptoms.

5. **AI Provider Investigation & Boundaries (`aiEvaluationProvider.ts`)**
   - **Devvit Web Compatibility Audit:** `@devvit/web/server` exposes `@devvit/external-endpoints/server` and `@devvit/settings`. Reddit's global HTTP Fetch allowlist permits server-side calls to Google Gemini (`generativelanguage.googleapis.com`) and OpenAI (`api.openai.com`) with secrets stored via `devvit secret set` / `@devvit/settings` (never exposed to browser clients).
   - **Current Local Phase 4.1.1 Status:** No live AI API key or paid billing service is configured in this repository. Offline deterministic evaluation (`NullAiEvaluationProvider`) handles all players identically without API cost or network dependency, while `MockAiEvaluationProvider` validates the `/api/` boundary, strict JSON schema validation, prompt-injection stripping, and non-penalising `technical_failure` / `pending_retry` handling.

## Timing, Freezing & Scoring (`src/shared/scoring.ts`, `sessionManager.ts`)

- **Orientation:** `40s` baseline bedroom exploration (`Skip / BEGIN` available).
- **Investigation:** **`150s`** per reality (`R1`–`R3`), plus optional early submission.
- **Finalisation (`finalizing_deductions`):** `30s` window once exploration ends (max combined duration: **9m 40s** excluding transitions). Character movement, interactions, inspection, zoom, fictional clock, and anomaly simulation freeze against captured evidence; active `<textarea>` drafts are preserved live in-place so unfinished typing is never discarded when time expires.
- **Provisional Scoring (`score-v2`, `0..1000`):** Full anomaly discovery / confirmed compound / correct stable claim = `+100` raw pts; partial compound = `+50` raw pts (capped at `50` partial or `100` max per compound anomaly); incorrect / insufficient evidence / wrong stable claim = **`-20` raw pts** (rebalanced from `-50` in `score-v1`); duplicates & missed = `0` pts; technical evaluation failures are excluded from penalties and accuracy.
- **Primary Results Metrics:** Final Score (`0–1000`), Accuracy (`%` or `N/A`), Correct Deductions, Incorrect Deductions, Missed Anomalies (plus Daily Leaderboard Position reserved for Phase 5).

## Phase 5 Preparation

- Future Phase 5 server-side daily manifests, Redis persistence, and authoritative verification will inherit `RULES_VERSION_PHASE_4 = '0.4.1.1'`, `SCORE_RULES_VERSION = 'score-v2'`, `EVALUATOR_VERSION = 'nl-eval-v2'`, `150s` exploration windows, `40s` orientation, `30s` frozen finalisation, and optional server-side AI assistance behind `/api/` with stored Devvit secrets.
