import { isDailyBoard } from '../../shared/daily.ts';

export function dailySaveKey(id: string): string {
  const host: unknown = Reflect.get(globalThis, 'devvit');
  const context =
    host && typeof host === 'object' && 'context' in host ? host.context : null;
  const user =
    context &&
    typeof context === 'object' &&
    'userId' in context &&
    typeof context.userId === 'string'
      ? context.userId
      : 'guest';
  return id + ':' + user;
}
export async function currentChallenge(): Promise<string> {
  const response = await fetch('/api/daily', {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Daily challenge unavailable');
  const data: unknown = await response.json();
  if (
    typeof data !== 'object' ||
    !data ||
    !('challenge' in data) ||
    typeof data.challenge !== 'string' ||
    !/^daily-v1-\d{4}-\d{2}-\d{2}$/.test(data.challenge)
  )
    throw new Error('Invalid day');
  return data.challenge;
}
export async function readBoard() {
  const response = await fetch('/api/daily/leaderboard', {
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('Leaderboard unavailable');
  const board: unknown = await response.json();
  if (!isDailyBoard(board)) throw new Error('Invalid leaderboard');
  return board;
}
