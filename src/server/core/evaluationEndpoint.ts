import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  containsPersonalInformation,
  parseEvaluationRequest,
  type EvaluationRequest,
} from './openaiEvaluation.ts';
import { evaluateReportSemantics } from '../../shared/evaluation/semanticEvaluator.ts';
import { validateAiEvaluationResponse } from '../../shared/evaluation/aiEvaluationProvider.ts';
import { ANOMALY_KNOWLEDGE_BASE } from '../../shared/evaluation/anomalyKnowledgeBase.ts';
import type { AiEvaluationResponse } from '../../shared/evaluation/naturalLanguageTypes.ts';
export type EvaluationConfiguration = {
  apiKey: string;
  model: string;
  user: string;
};
export type EvaluationStore = {
  get(key: string): Promise<string | undefined>;
  set(
    key: string,
    value: string,
    options: { nx?: boolean; expiration: Date }
  ): Promise<string>;
  incrBy(key: string, amount: number): Promise<number>;
  expire(key: string, seconds: number): Promise<void | number>;
};
const digest = (text: string): string =>
  createHash('sha256').update(text).digest('hex');
const allowedIds = new Set(
  ANOMALY_KNOWLEDGE_BASE.map((entry) => entry.anomalyId)
);
export function createEvaluationApi(dependencies: {
  configuration: () => Promise<EvaluationConfiguration | null>;
  store: EvaluationStore;
  interpret: (
    request: EvaluationRequest,
    config: EvaluationConfiguration
  ) => Promise<AiEvaluationResponse>;
}): Hono {
  const evaluationApi = new Hono();
  evaluationApi.get('/evaluation-policy', async (c) => {
    try {
      return c.json({ enabled: (await dependencies.configuration()) !== null });
    } catch {
      return c.json({ enabled: false });
    }
  });

  evaluationApi.use('/evaluate-deduction', bodyLimit({ maxSize: 2048 }));
  evaluationApi.post('/evaluate-deduction', async (c) => {
    try {
      const config = await dependencies.configuration();
      if (config === null)
        return c.json({ configured: false, reason: 'disabled' }, 403);
      const raw: unknown = await c.req.json();
      const request = parseEvaluationRequest(raw);
      if (request === null)
        return c.json({ configured: false, reason: 'invalid_request' }, 400);
      if (containsPersonalInformation(request.reportText))
        return c.json({ configured: false, reason: 'privacy_block' }, 422);
      const semantic = evaluateReportSemantics({
        objectId: request.objectId,
        additionalObjectIds: request.additionalObjectIds,
        text: request.reportText,
      });
      if (!semantic.needsAiAssistance)
        return c.json({ configured: false, reason: 'deterministic_only' }, 422);
      const cacheKey = `ai:interpretation:${config.user}:${digest(JSON.stringify([config.model, request]))}`;
      const cached = await dependencies.store.get(cacheKey);
      if (cached) {
        const value: unknown = JSON.parse(cached);
        const result = validateAiEvaluationResponse(value, allowedIds);
        if (result)
          return c.json({ configured: true, provider: 'openai', result });
      }
      // Fixed expiring slots bound concurrency across serverless workers, including
      // crashed workers. Identical in-flight requests share an expiring dedupe key.
      const duplicate = await dependencies.store.set(
        `${cacheKey}:inflight`,
        '1',
        { nx: true, expiration: new Date(Date.now() + 20000) }
      );
      if (duplicate !== 'OK')
        return c.json({ configured: false, reason: 'busy_retry' }, 429);
      let leased = false;
      for (let slot = 0; slot < 5; slot++) {
        if (
          (await dependencies.store.set(`ai:provider-lease:${slot}`, '1', {
            nx: true,
            expiration: new Date(Date.now() + 20000),
          })) === 'OK'
        ) {
          leased = true;
          break;
        }
      }
      if (!leased)
        return c.json({ configured: false, reason: 'busy_retry' }, 429);
      const day = new Date().toISOString().slice(0, 10);
      const expiry = 172800;
      const userKey = `ai:budget:${day}:${config.user}`;
      const globalKey = `ai:budget:${day}:all`;
      const used = await dependencies.store.incrBy(userKey, 1);
      await dependencies.store.expire(userKey, expiry);
      if (used > 15)
        return c.json({ configured: false, reason: 'daily_limit' }, 429);
      const allUsed = await dependencies.store.incrBy(globalKey, 1);
      await dependencies.store.expire(globalKey, expiry);
      if (allUsed > 100)
        return c.json({ configured: false, reason: 'daily_limit' }, 429);
      const result = await dependencies.interpret(request, config);
      await dependencies.store.set(cacheKey, JSON.stringify(result), {
        expiration: new Date(Date.now() + 86400000),
      });
      return c.json({ configured: true, provider: 'openai', result });
    } catch {
      // No report text, prompts, provider body, or credential-bearing errors logged.
      return c.json({ configured: false, reason: 'technical_failure' }, 503);
    }
  });

  return evaluationApi;
}
