import { ANOMALY_KNOWLEDGE_BASE } from './anomalyKnowledgeBase.ts';
import type {
  AiEvaluationProvider,
  AiEvaluationRequest,
  AiEvaluationResponse,
} from './naturalLanguageTypes.ts';
import { sanitizePlayerReportText } from './textNormalization.ts';

const VALID_AI_STATUSES = new Set<string>([
  'matched',
  'partially_matched',
  'contradicted',
  'too_vague',
  'no_supported_match',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Strictly validates untrusted AI evaluation JSON without TypeScript casts.
 * Returns null if schema, status, confidence range, or IDs fail validation.
 */
export function validateAiEvaluationResponse(
  raw: unknown,
  allowedAnomalyIds: ReadonlySet<string>
): AiEvaluationResponse | null {
  if (!isPlainRecord(raw)) {
    return null;
  }

  const candidateAnomalyId = raw['candidateAnomalyId'];
  const candidateDeductionId = raw['candidateDeductionId'];
  const semanticStatus = raw['semanticStatus'];
  const contradiction = raw['contradiction'];
  const confidence = raw['confidence'];
  const briefExplanation = raw['briefExplanation'];

  if (candidateAnomalyId !== null && typeof candidateAnomalyId !== 'string') {
    return null;
  }
  if (
    typeof candidateAnomalyId === 'string' &&
    !allowedAnomalyIds.has(candidateAnomalyId)
  ) {
    return null;
  }

  if (
    candidateDeductionId !== null &&
    typeof candidateDeductionId !== 'string'
  ) {
    return null;
  }

  if (
    typeof semanticStatus !== 'string' ||
    !VALID_AI_STATUSES.has(semanticStatus)
  ) {
    return null;
  }

  if (typeof contradiction !== 'boolean') {
    return null;
  }

  if (
    typeof confidence !== 'number' ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    return null;
  }

  if (typeof briefExplanation !== 'string') {
    return null;
  }
  if (contradiction !== (semanticStatus === 'contradicted')) return null;
  if (
    (semanticStatus === 'matched' || semanticStatus === 'partially_matched') &&
    confidence < 0.8
  )
    return null;

  if (
    Object.keys(raw).some(
      (key) =>
        ![
          'candidateAnomalyId',
          'candidateDeductionId',
          'semanticStatus',
          'contradiction',
          'confidence',
          'briefExplanation',
        ].includes(key)
    )
  )
    return null;
  const matched =
    semanticStatus === 'matched' || semanticStatus === 'partially_matched';
  if (matched) {
    const entry = ANOMALY_KNOWLEDGE_BASE.find(
      (item) => item.anomalyId === candidateAnomalyId
    );
    if (
      contradiction ||
      entry === undefined ||
      !entry.matchRules.some(
        (rule) =>
          rule.canonicalDeductionId === candidateDeductionId &&
          rule.matchType ===
            (semanticStatus === 'partially_matched' ? 'partial' : 'full')
      )
    )
      return null;
  } else if (candidateAnomalyId !== null || candidateDeductionId !== null)
    return null;

  const normalizedStatus: AiEvaluationResponse['semanticStatus'] =
    semanticStatus === 'matched' ||
    semanticStatus === 'partially_matched' ||
    semanticStatus === 'contradicted' ||
    semanticStatus === 'too_vague'
      ? semanticStatus
      : 'no_supported_match';

  return {
    candidateAnomalyId,
    candidateDeductionId,
    semanticStatus: normalizedStatus,
    contradiction,
    confidence,
    briefExplanation: sanitizePlayerReportText(briefExplanation),
  };
}

/**
 * Builds a spoiler-free, sanitized request payload for optional AI assistance.
 * Never transmits hidden active anomaly state or personal player identifiers.
 */
export function buildAiEvaluationRequest(input: {
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly reportText: string;
}): AiEvaluationRequest {
  const additionalObjectIds = input.additionalObjectIds ?? [];
  const relevantEntries = ANOMALY_KNOWLEDGE_BASE.filter((entry) => {
    if (input.objectId === 'room') {
      return true;
    }
    const allObjects = new Set([input.objectId, ...additionalObjectIds]);
    return (
      entry.primaryObjectIds.some((id) => allObjects.has(id)) ||
      (entry.optionalLinkedObjectIds?.some((id) => allObjects.has(id)) ?? false)
    );
  });

  return {
    objectId: input.objectId,
    additionalObjectIds,
    sanitizedReportText: sanitizePlayerReportText(input.reportText),
    relevantAnomalies: relevantEntries.map((entry) => ({
      anomalyId: entry.anomalyId,
      canonicalDeductionId:
        entry.matchRules[0]?.canonicalDeductionId ??
        `${entry.anomalyId}:unknown`,
      canonicalBehavior: entry.canonicalBehavior,
      requiredConceptsSummary: entry.matchRules
        .map((rule) =>
          rule.anyOfGroups.map((group) => group.join(' | ')).join(' AND ')
        )
        .join(' OR '),
    })),
  };
}

/**
 * Default offline fallback provider when no remote AI evaluation service is attached.
 */
export class NullAiEvaluationProvider implements AiEvaluationProvider {
  public readonly providerId = 'null-offline';

  public isAvailable(): boolean {
    return false;
  }

  public async evaluateAmbiguousReport(
    _request: AiEvaluationRequest
  ): Promise<AiEvaluationResponse> {
    return {
      candidateAnomalyId: null,
      candidateDeductionId: null,
      semanticStatus: 'no_supported_match',
      contradiction: false,
      confidence: 0,
      briefExplanation: 'No external AI evaluation provider configured.',
    };
  }
}

export type MockAiResolver = (
  request: AiEvaluationRequest
) => Promise<AiEvaluationResponse> | AiEvaluationResponse;

/**
 * Test and development double simulating provider responses, outages, or malformed outputs.
 */
export class MockAiEvaluationProvider implements AiEvaluationProvider {
  public readonly providerId: string;
  private readonly available: boolean;
  private readonly resolver: MockAiResolver;

  public constructor(options: {
    readonly providerId?: string;
    readonly available?: boolean;
    readonly resolver: MockAiResolver;
  }) {
    this.providerId = options.providerId ?? 'mock-ai';
    this.available = options.available ?? true;
    this.resolver = options.resolver;
  }

  public isAvailable(): boolean {
    return this.available;
  }

  public async evaluateAmbiguousReport(
    request: AiEvaluationRequest
  ): Promise<AiEvaluationResponse> {
    return this.resolver(request);
  }
}

/**
 * Optional Devvit server-side adapter calling POST /api/evaluate-deduction.
 * Disabled by default (`enabled = false`); falls back cleanly to deterministic
 * evaluation when no server AI secret is configured or when offline.
 */
export class ServerAiEvaluationProvider implements AiEvaluationProvider {
  public readonly providerId = 'server-api-ai';
  private readonly endpoint: string;
  private readonly enabled: boolean;

  public constructor(options?: {
    readonly endpoint?: string;
    readonly enabled?: boolean;
  }) {
    this.endpoint = options?.endpoint ?? '/api/evaluate-deduction';
    this.enabled = options?.enabled ?? false;
  }

  public isAvailable(): boolean {
    return this.enabled && typeof fetch === 'function';
  }

  public async evaluateAmbiguousReport(
    request: AiEvaluationRequest
  ): Promise<AiEvaluationResponse> {
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        objectId: request.objectId,
        additionalObjectIds: request.additionalObjectIds,
        reportText: request.sanitizedReportText,
        completedSession: true,
      }),
    });

    if (!response.ok) {
      throw new Error(
        `AI evaluation endpoint returned HTTP ${response.status}.`
      );
    }

    const json: unknown = await response.json();
    if (!isPlainRecord(json)) {
      throw new Error('AI evaluation endpoint returned invalid payload.');
    }

    if (json['configured'] === false) {
      throw new Error('Server AI provider is not configured.');
    }

    const resultPayload = json['result'] ?? json;
    const allowedIds = new Set(
      request.relevantAnomalies.map((item) => item.anomalyId)
    );
    const validated = validateAiEvaluationResponse(resultPayload, allowedIds);
    if (validated === null) {
      throw new Error('Server AI provider returned malformed schema.');
    }
    return validated;
  }
}
