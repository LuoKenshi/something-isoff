# Natural-Language Deduction & Phase 4.1 Architecture

## Overview

Phase 4.1 replaces predetermined multiple-choice anomaly lists with a spoiler-free, natural-language deduction system evaluated through a modular **hybrid deterministic + AI-assisted pipeline** paired with **independent gameplay evidence verification**.

## Core Modules

1. **Normalization & Sanitization (`src/client/core/textNormalization.ts`)**
   - NFKC Unicode canonicalization, control/zero-width character stripping, HTML tag removal, max `300`-character truncation (`MAX_REPORT_LENGTH`), prompt-injection/adversarial detection, contraction expansion preserving explicit negations (`wasn't -> was not`), domain phrase normalization, and conservative bounded typo correction.

2. **Semantic Concept & Relation Extraction (`src/client/core/semanticConcepts.ts`)**
   - Extracts subject tags (`reflection_subject`, `clock_subject`, `tv_subject`, `shadow_subject`, etc.), behavioral/relational concepts (`not_copying`, `time_backward`, `second_figure`, `shadow_toward_light`, `nested_interior`, `door_loops_room`, `upside_down`, `note_changes`, `moved_position`, `unobserved`, `unexplained_entry`, `action_reverted`, `causal_link`), clause-scoped negations, direct contradictions, and multi-claim shotgun attempts (`unrelatedAnomalyClaimCount >= 3`).

3. **Versioned Knowledge Base (`src/client/core/anomalyKnowledgeBase.ts`)**
   - Stores authored definitions (`ANOMALY_KNOWLEDGE_VERSION = 'kb-v1.0'`) for all 12 anomalies (`A01`–`A12`), separating canonical behavior, grounded player explanations, observable evidence criteria, concept match rules, supporting concepts, and disconfirming/wrong-behavior concepts. Never leaked to player UI during active exploration.

4. **Rule & Semantic Evaluators (`ruleBasedEvaluator.ts`, `semanticEvaluator.ts`)**
   - Scores candidate rules within the selected object scope (`'room'` allows cross-room reports), filters vagueness (`"the mirror is weird"` -> `too_vague`), disconfirming contradictions (`"clock runs backwards and is frozen"` / `"clock is frozen"` -> `contradicted`), wrong behaviors (`"reflection disappeared"` -> `no_supported_match`), and identifies ambiguous multi-candidate interpretations.

5. **AI Provider Abstraction (`aiEvaluationProvider.ts`) & Hybrid Orchestrator (`hybridDeductionEvaluator.ts`)**
   - `AiEvaluationProvider` defines a provider-agnostic async interface (`NullAiEvaluationProvider` offline default, `MockAiEvaluationProvider` test double).
   - `buildAiEvaluationRequest` strips personal identifiers and omits active scenario truth so hidden anomalies cannot leak.
   - `validateAiEvaluationResponse` enforces strict runtime schema checking without TypeScript casts; invalid responses or service outages fall back seamlessly (`fallback_deterministic` / `pending_retry`) without crashing or unfairly penalizing the player.
   - Independent gameplay evidence verification checks `RealityEvidenceSnapshot` (`observable: true`) so correct text without in-world observation returns `insufficient_evidence`.

## Timing, Freezing & Scoring (`src/shared/scoring.ts`, `sessionManager.ts`)

- **Orientation:** `40s` baseline bedroom exploration (`Skip / BEGIN` available).
- **Investigation:** `90s` per reality with live exploration.
- **Finalisation (`finalizing_deductions`):** `30s` window once exploration ends; movement, object interactions, close inspection, zoom, fictional clock, and anomaly simulation freeze against a captured evidence snapshot while the player creates, edits, or deletes notes, toggles `"Nothing seems out of place."`, or submits early.
- **Provisional Scoring (`score-v1`, `0..1000`):** Full anomaly discovery / confirmed compound / correct stable claim = `+100` raw pts; partial compound = `+50` raw pts (capped at `100` max per compound); incorrect / insufficient evidence / wrong stable claim = `-50` raw pts; semantic duplicates = `0` pts.
- **Simplified Results Metrics:** Score (`0–1000`), Accuracy (`%` or `N/A` when no evaluable deductions were submitted), Correct Deductions, Incorrect Deductions, Missed Anomalies, and Time Spent, paired with a personalized reality review displaying the player's own written words and grounded explanations.

## Phase 5 Preparation

- Deterministic rules (`RULES_VERSION_PHASE_4 = '0.4.1'`), scoring (`SCORE_RULES_VERSION = 'score-v1'`), evaluator (`nl-eval-v1`), and KB versions (`kb-v1.0`) sit cleanly in shared/pure TS modules ready for Phase 5 server-side daily seeding, Redis persistence, and authoritative verification.
