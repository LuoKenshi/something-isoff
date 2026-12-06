import { ANOMALY_KNOWLEDGE_BASE } from './anomalyKnowledgeBase.ts';
import type {
  AnomalyKnowledgeEntry,
  KnowledgeConceptRequirement,
  SemanticExtractionResult,
} from './naturalLanguageTypes.ts';
import { extractSemanticConcepts } from './semanticConcepts.ts';

export type RuleCandidateMatch = {
  readonly anomalyId: string;
  readonly canonicalDeductionId: string;
  readonly matchType: 'full' | 'partial';
  readonly partialReason?: string;
  readonly symptomTag?: string;
  readonly matchedConcepts: readonly string[];
  readonly missingConcepts: readonly string[];
  readonly disconfirmingHits: readonly string[];
  readonly wrongBehaviorHits: readonly string[];
  readonly negatedRequiredHits: readonly string[];
  readonly objectScopeMatch: boolean;
  readonly score: number;
};

export function isSupportedCandidate(candidate: RuleCandidateMatch): boolean {
  return (
    candidate.objectScopeMatch &&
    candidate.missingConcepts.length === 0 &&
    candidate.disconfirmingHits.length === 0 &&
    candidate.wrongBehaviorHits.length === 0 &&
    candidate.negatedRequiredHits.length === 0
  );
}

export type RuleEvaluationOutput = {
  readonly extraction: SemanticExtractionResult;
  readonly candidates: readonly RuleCandidateMatch[];
  readonly negatedTargetConcepts: readonly string[];
  readonly wrongBehaviorDetected: boolean;
};

function matchesObjectScope(
  entry: AnomalyKnowledgeEntry,
  objectId: string,
  additionalObjectIds: readonly string[]
): boolean {
  if (objectId === 'room') {
    return true;
  }
  const selectedObjects = new Set([objectId, ...additionalObjectIds]);
  if (entry.primaryObjectIds.some((id) => selectedObjects.has(id))) {
    return true;
  }
  if (
    entry.optionalLinkedObjectIds !== undefined &&
    entry.optionalLinkedObjectIds.some((id) => selectedObjects.has(id))
  ) {
    return true;
  }
  return false;
}

function evaluateRuleRequirement(
  rule: KnowledgeConceptRequirement,
  concepts: ReadonlySet<string>,
  negatedConcepts: ReadonlySet<string>
): {
  readonly matchedGroups: number;
  readonly totalGroups: number;
  readonly matchedConcepts: readonly string[];
  readonly missingConcepts: readonly string[];
  readonly negatedRequiredHits: readonly string[];
} {
  const matchedConcepts: string[] = [];
  const missingConcepts: string[] = [];
  const negatedRequiredHits: string[] = [];
  let matchedGroups = 0;

  for (const group of rule.anyOfGroups) {
    const hits = group.filter((concept) => concepts.has(concept));
    const negatedHits = group.filter((concept) => negatedConcepts.has(concept));
    if (hits.length > 0) {
      matchedGroups += 1;
      for (const hit of hits) {
        if (!matchedConcepts.includes(hit)) {
          matchedConcepts.push(hit);
        }
      }
    } else {
      const representative = group[0];
      if (
        representative !== undefined &&
        !missingConcepts.includes(representative)
      ) {
        missingConcepts.push(representative);
      }
      for (const neg of negatedHits) {
        if (!negatedRequiredHits.includes(neg)) {
          negatedRequiredHits.push(neg);
        }
      }
    }
  }

  return {
    matchedGroups,
    totalGroups: rule.anyOfGroups.length,
    matchedConcepts,
    missingConcepts,
    negatedRequiredHits,
  };
}

/**
 * Deterministically evaluates player report semantics against the anomaly
 * knowledge base rules without reading hidden active anomaly state.
 */
export function evaluateReportRules(input: {
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly text: string;
}): RuleEvaluationOutput {
  const extraction = extractSemanticConcepts(input.text, {
    selectedObjectId: input.objectId,
  });
  const conceptSet = new Set(extraction.concepts);
  const negatedSet = new Set(extraction.negatedConcepts);
  const additional = input.additionalObjectIds ?? [];

  const candidates: RuleCandidateMatch[] = [];
  const negatedTargetSet = new Set<string>();
  let wrongBehaviorDetected = false;

  for (const entry of ANOMALY_KNOWLEDGE_BASE) {
    const objectScopeMatch = matchesObjectScope(
      entry,
      input.objectId,
      additional
    );
    if (!objectScopeMatch) {
      continue;
    }

    const disconfirmingHits = entry.disconfirmingConcepts.filter((c) =>
      conceptSet.has(c)
    );
    const wrongBehaviorHits = entry.wrongBehaviorConcepts.filter((c) =>
      conceptSet.has(c)
    );
    if (wrongBehaviorHits.length > 0) {
      wrongBehaviorDetected = true;
    }

    const supportingHits = entry.supportingConcepts.filter((c) =>
      conceptSet.has(c)
    );

    let bestEntryMatch: RuleCandidateMatch | null = null;

    for (const rule of entry.matchRules) {
      const ruleEval = evaluateRuleRequirement(rule, conceptSet, negatedSet);
      for (const neg of ruleEval.negatedRequiredHits) {
        negatedTargetSet.add(neg);
      }

      const ratio =
        ruleEval.totalGroups > 0
          ? ruleEval.matchedGroups / ruleEval.totalGroups
          : 0;
      const allMatched = ruleEval.matchedGroups === ruleEval.totalGroups;

      const supportBoost = Math.min(0.12, supportingHits.length * 0.04);
      const disconfirmPenalty =
        disconfirmingHits.length * 0.45 +
        wrongBehaviorHits.length * 0.35 +
        ruleEval.negatedRequiredHits.length * 0.4;

      const compoundBonus =
        entry.isCompound && rule.matchType === 'full' && allMatched ? 0.08 : 0;
      const partialPenalty = rule.matchType === 'partial' ? 0.14 : 0;

      const mentionedBoost =
        input.objectId === 'room' &&
        entry.primaryObjectIds.some((id) =>
          extraction.mentionedObjectIds.includes(id)
        )
          ? 0.06
          : 0;

      const rawScore =
        ratio * 0.85 +
        supportBoost +
        compoundBonus +
        mentionedBoost -
        partialPenalty -
        disconfirmPenalty;
      const score = Math.max(0, Math.min(1, Number(rawScore.toFixed(4))));

      const candidate: RuleCandidateMatch = {
        anomalyId: entry.anomalyId,
        canonicalDeductionId: rule.canonicalDeductionId,
        matchType: rule.matchType,
        ...(rule.partialReason !== undefined
          ? { partialReason: rule.partialReason }
          : {}),
        ...(rule.symptomTag !== undefined
          ? { symptomTag: rule.symptomTag }
          : {}),
        matchedConcepts: ruleEval.matchedConcepts,
        missingConcepts: ruleEval.missingConcepts,
        disconfirmingHits,
        wrongBehaviorHits,
        negatedRequiredHits: ruleEval.negatedRequiredHits,
        objectScopeMatch,
        score,
      };

      if (bestEntryMatch === null || candidate.score > bestEntryMatch.score) {
        bestEntryMatch = candidate;
      }
    }

    if (bestEntryMatch !== null) {
      candidates.push(bestEntryMatch);
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  return {
    extraction,
    candidates,
    negatedTargetConcepts: [...negatedTargetSet],
    wrongBehaviorDetected,
  };
}
