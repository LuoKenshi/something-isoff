export const DAILY_RULES = 'daily-v1';
export const DAILY_REPLAY_ENABLED = true;
export function dailyId(now = new Date()): string {
  return DAILY_RULES + '-' + now.toISOString().slice(0, 10);
}
export type DailyBoard = {
  challenge: string;
  entries: { name: string; score: number }[];
};
export function isDailyBoard(value: unknown): value is DailyBoard {
  return (
    typeof value === 'object' &&
    value !== null &&
    'challenge' in value &&
    typeof value.challenge === 'string' &&
    /^daily-v1-\d{4}-\d{2}-\d{2}$/.test(value.challenge) &&
    'entries' in value &&
    Array.isArray(value.entries) &&
    value.entries.every(
      (row: unknown) =>
        typeof row === 'object' &&
        row !== null &&
        'name' in row &&
        typeof row.name === 'string' &&
        'score' in row &&
        typeof row.score === 'number' &&
        Number.isFinite(row.score)
    )
  );
}
