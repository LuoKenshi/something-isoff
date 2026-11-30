import { ServerAiEvaluationProvider } from '../core/aiEvaluationProvider.ts';

/** No provider calls while exploring, writing, editing, or between realities. */
export async function completedSessionProvider(): Promise<ServerAiEvaluationProvider | null> {
  try {
    const response = await fetch('/api/evaluation-policy', {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const policy: unknown = await response.json();
    return typeof policy === 'object' &&
      policy !== null &&
      'enabled' in policy &&
      policy.enabled === true
      ? new ServerAiEvaluationProvider({ enabled: true })
      : null;
  } catch {
    return null;
  }
}
