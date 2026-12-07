import type { AnomalyVisualOverrides } from './anomalyTypes.ts';

export const NOTEBOOK_SPREAD_COUNT = 3;
const SPREADS = [
  ['Day 1. Everything looks ordinary.', 'Shopping: tea, bread, soap.'],
  ['Remember to water the plant.', 'Tuesday: return the borrowed book.'],
  ['The rain stopped before lunch.', 'Tomorrow: clean the window.'],
];

/** Page content stays separate from rendering and physical page-turn animation. */
export function getDeskNotebookSpread(
  page: number,
  overrides?: Pick<
    AnomalyVisualOverrides,
    'deskEndlessPageActive' | 'deskRewritingText'
  >
): { left: string; right: string; leftNumber: number; rightNumber: number } {
  const spread = overrides?.deskEndlessPageActive
    ? 1
    : Math.min(SPREADS.length, Math.max(1, Math.floor(page)));
  const index = overrides?.deskEndlessPageActive
    ? 0
    : (spread - 1) % SPREADS.length;
  const text = SPREADS[index] ?? SPREADS[0];
  return {
    left: overrides?.deskRewritingText ?? text?.[0] ?? '',
    right:
      overrides?.deskRewritingText === undefined
        ? (text?.[1] ?? '')
        : 'These words were different a moment ago.',
    leftNumber: spread * 2 - 1,
    rightNumber: spread * 2,
  };
}
