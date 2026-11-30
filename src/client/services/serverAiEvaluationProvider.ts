import type {
  AiEvaluationProvider,
  AiEvaluationRequest,
  AiEvaluationResponse,
} from '../../shared/evaluation/naturalLanguageTypes.ts';
import { validateAiEvaluationResponse } from '../../shared/evaluation/aiEvaluationProvider.ts';
/** Client HTTP transport only; attempted failures propagate to pending/retry. */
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
    if (typeof json !== 'object' || json === null || Array.isArray(json)) {
      throw new Error('AI evaluation endpoint returned invalid payload.');
    }

    if ('configured' in json && json.configured === false) {
      throw new Error('Server AI provider is not configured.');
    }

    const resultPayload: unknown = 'result' in json ? json.result : json;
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
