import { createHash } from 'node:crypto';
import { context, redis, settings } from '@devvit/web/server';
import { createEvaluationApi } from '../core/evaluationEndpoint.ts';
import { requestOpenAiInterpretation } from '../core/openaiEvaluation.ts';
const digest = (text: string): string =>
  createHash('sha256').update(text).digest('hex');
async function configuration(): Promise<{
  apiKey: string;
  model: string;
  user: string;
} | null> {
  if (
    !context.userId ||
    !context.postId ||
    context.subredditName?.toLowerCase() !== 'something_isoff_dev'
  )
    return null;
  const [enabled, approved, key, model, testers] = await Promise.all([
    settings.get('aiEvaluationEnabled'),
    settings.get('aiSafetyReviewed'),
    settings.get('aiApiKey'),
    settings.get('aiModel'),
    settings.get('aiTestUserIds'),
  ]);
  if (
    enabled !== true ||
    approved !== true ||
    typeof key !== 'string' ||
    !key.trim() ||
    typeof model !== 'string' ||
    !/^[a-zA-Z0-9.-]{1,80}$/.test(model) ||
    typeof testers !== 'string' ||
    !testers
      .split(',')
      .map((id) => id.trim())
      .includes(context.userId)
  )
    return null;
  return { apiKey: key, model, user: digest(context.userId) };
}

export const evaluationApi = createEvaluationApi({
  configuration,
  store: redis,
  interpret: requestOpenAiInterpretation,
});
