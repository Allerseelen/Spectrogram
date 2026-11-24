import { multiplesIn, niceStep, type Tick } from './ticks';

const MAX_TIME_TICKS = 10;

export const TIME_AXIS_TITLE = 'Time (s)';

/** Ticks in seconds across a view from `startS` to `endS` (default: the whole Time Span from 0). */
export function timeTicks(endS: number, startS = 0): Tick[] {
  const span = endS - startS;
  const step = niceStep(span, MAX_TIME_TICKS);
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return multiplesIn(startS, endS, step).map((s) => ({
    value: s,
    unit: (s - startS) / span,
    label: s.toFixed(decimals),
  }));
}
