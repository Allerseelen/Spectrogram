import { timeToUnit, type TimeView } from './plotGeometry';
import { multiplesIn, niceStep, type Tick } from './ticks';

const MAX_TIME_TICKS = 10;

export const TIME_AXIS_TITLE = 'Time (s)';

/** Ticks in seconds across `view` (the whole Time Span, or less when zoomed). */
export function timeTicks(view: TimeView): Tick[] {
  const step = niceStep(view.endS - view.startS, MAX_TIME_TICKS);
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  return multiplesIn(view.startS, view.endS, step).map((s) => ({
    value: s,
    unit: timeToUnit(s, view),
    label: s.toFixed(decimals),
  }));
}
