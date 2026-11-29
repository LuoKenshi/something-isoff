import { Hono } from 'hono';
import { context, redis, reddit, settings } from '@devvit/web/server';
import type {
  AiDeductionEvaluateApiResponse,
  DecrementResponse,
  IncrementResponse,
  InitResponse,
} from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const [count, username] = await Promise.all([
      redis.get('count'),
      reddit.getCurrentUsername(),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Optional server-side AI semantic interpretation adapter.
 * - Never embeds API keys in client code or exposes secrets.
 * - Never triggers external paid API calls unless explicitly configured via
 *   Devvit App Settings/Secrets (`aiEvaluationEnabled = true` and `aiApiKey`).
 * - Only forwards sanitized report wording + spoiler-free candidate descriptions.
 */
api.post('/evaluate-deduction', async (c) => {
  try {
    const body: unknown = await c.req.json();
    if (
      !isRecord(body) ||
      typeof body['sanitizedReportText'] !== 'string' ||
      typeof body['objectId'] !== 'string' ||
      !Array.isArray(body['relevantAnomalies'])
    ) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Invalid deduction evaluation payload.' },
        400
      );
    }

    let enabled = false;
    let apiKey: string | undefined;
    let providerName = 'gemini';

    try {
      const enabledSetting = await settings.get<boolean>('aiEvaluationEnabled');
      const keySetting = await settings.get<string>('aiApiKey');
      const providerSetting = await settings.get<string>('aiProvider');
      enabled = enabledSetting === true;
      if (typeof keySetting === 'string' && keySetting.trim().length > 0) {
        apiKey = keySetting.trim();
      }
      if (
        typeof providerSetting === 'string' &&
        providerSetting.trim().length > 0
      ) {
        providerName = providerSetting.trim().toLowerCase();
      }
    } catch {
      // Devvit settings unavailable in isolated test/offline context
    }

    if (!enabled || apiKey === undefined) {
      return c.json<AiDeductionEvaluateApiResponse>({
        configured: false,
        reason:
          'Server AI evaluation is disabled or missing configured Devvit secret.',
      });
    }

    const promptText = JSON.stringify({
      objectId: body['objectId'],
      additionalObjectIds: body['additionalObjectIds'] ?? [],
      playerReport: body['sanitizedReportText'].slice(0, 300),
      candidates: body['relevantAnomalies'],
    });

    if (providerName === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Classify whether playerReport matches one of the spoiler-free candidate anomalies. Return JSON only: {candidateAnomalyId, candidateDeductionId, semanticStatus, contradiction, confidence, briefExplanation}.',
            },
            { role: 'user', content: promptText },
          ],
        }),
      });
      if (!res.ok) {
        return c.json<AiDeductionEvaluateApiResponse>({
          configured: false,
          reason: `Upstream OpenAI request failed (${res.status}).`,
        });
      }
      const data: unknown = await res.json();
      if (isRecord(data) && Array.isArray(data['choices'])) {
        const firstChoice = data['choices'][0];
        if (
          isRecord(firstChoice) &&
          isRecord(firstChoice['message']) &&
          typeof firstChoice['message']['content'] === 'string'
        ) {
          const parsed: unknown = JSON.parse(firstChoice['message']['content']);
          if (
            isRecord(parsed) &&
            typeof parsed['semanticStatus'] === 'string' &&
            typeof parsed['contradiction'] === 'boolean' &&
            typeof parsed['confidence'] === 'number' &&
            typeof parsed['briefExplanation'] === 'string'
          ) {
            return c.json<AiDeductionEvaluateApiResponse>({
              configured: true,
              provider: 'openai',
              result: {
                candidateAnomalyId:
                  typeof parsed['candidateAnomalyId'] === 'string'
                    ? parsed['candidateAnomalyId']
                    : null,
                candidateDeductionId:
                  typeof parsed['candidateDeductionId'] === 'string'
                    ? parsed['candidateDeductionId']
                    : null,
                semanticStatus:
                  parsed['semanticStatus'] === 'matched' ||
                  parsed['semanticStatus'] === 'partially_matched' ||
                  parsed['semanticStatus'] === 'contradicted' ||
                  parsed['semanticStatus'] === 'too_vague'
                    ? parsed['semanticStatus']
                    : 'no_supported_match',
                contradiction: parsed['contradiction'],
                confidence: Math.max(0, Math.min(1, parsed['confidence'])),
                briefExplanation: parsed['briefExplanation'].slice(0, 300),
              },
            });
          }
        }
      }
      return c.json<AiDeductionEvaluateApiResponse>({
        configured: false,
        reason: 'Invalid upstream OpenAI response format.',
      });
    }

    // Default: Gemini REST generateContent
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Classify whether playerReport matches one of the candidate anomalies. Return JSON only with keys: candidateAnomalyId, candidateDeductionId, semanticStatus (matched|partially_matched|contradicted|too_vague|no_supported_match), contradiction (boolean), confidence (0..1), briefExplanation.\n\n${promptText}`,
              },
            ],
          },
        ],
      }),
    });

    if (!geminiRes.ok) {
      return c.json<AiDeductionEvaluateApiResponse>({
        configured: false,
        reason: `Upstream Gemini request failed (${geminiRes.status}).`,
      });
    }

    const geminiJson: unknown = await geminiRes.json();
    if (isRecord(geminiJson) && Array.isArray(geminiJson['candidates'])) {
      const cand = geminiJson['candidates'][0];
      if (
        isRecord(cand) &&
        isRecord(cand['content']) &&
        Array.isArray(cand['content']['parts'])
      ) {
        const part = cand['content']['parts'][0];
        if (isRecord(part) && typeof part['text'] === 'string') {
          const parsed: unknown = JSON.parse(part['text']);
          if (
            isRecord(parsed) &&
            typeof parsed['semanticStatus'] === 'string' &&
            typeof parsed['contradiction'] === 'boolean' &&
            typeof parsed['confidence'] === 'number' &&
            typeof parsed['briefExplanation'] === 'string'
          ) {
            return c.json<AiDeductionEvaluateApiResponse>({
              configured: true,
              provider: 'gemini',
              result: {
                candidateAnomalyId:
                  typeof parsed['candidateAnomalyId'] === 'string'
                    ? parsed['candidateAnomalyId']
                    : null,
                candidateDeductionId:
                  typeof parsed['candidateDeductionId'] === 'string'
                    ? parsed['candidateDeductionId']
                    : null,
                semanticStatus:
                  parsed['semanticStatus'] === 'matched' ||
                  parsed['semanticStatus'] === 'partially_matched' ||
                  parsed['semanticStatus'] === 'contradicted' ||
                  parsed['semanticStatus'] === 'too_vague'
                    ? parsed['semanticStatus']
                    : 'no_supported_match',
                contradiction: parsed['contradiction'],
                confidence: Math.max(0, Math.min(1, parsed['confidence'])),
                briefExplanation: parsed['briefExplanation'].slice(0, 300),
              },
            });
          }
        }
      }
    }

    return c.json<AiDeductionEvaluateApiResponse>({
      configured: false,
      reason: 'Invalid upstream Gemini response format.',
    });
  } catch {
    return c.json<AiDeductionEvaluateApiResponse>({
      configured: false,
      reason: 'Server AI request failed.',
    });
  }
});
