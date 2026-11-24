import { multiplesIn, niceStep, type Tick } from './ticks';

/**
 * Stack-wide frequency axis (SPEC §5). Only the linear scale exists so far;
 * other scales (Log, Bark, Mel) are added as further `FrequencyScaleId`s with
 * an entry in `WARPS` plus a tick strategy.
 */
export type FrequencyScaleId = 'linear';

export interface FrequencyAxis {
  readonly scale: FrequencyScaleId;
  readonly minHz: number;
  readonly maxHz: number;
}

export const MIN_FREQUENCY_HZ = 20;
export const DEFAULT_FREQUENCY_AXIS: FrequencyAxis = { scale: 'linear', minHz: 20, maxHz: 10000 };

/** Monotonic warp from Hz to the scale's own units, and its inverse. */
interface Warp {
  forward(hz: number): number;
  inverse(units: number): number;
}

const WARPS: Record<FrequencyScaleId, Warp> = {
  linear: { forward: (hz) => hz, inverse: (u) => u },
};

/** Position of `hz` on the axis: 0 at minHz (bottom), 1 at maxHz (top). */
export function frequencyToUnit(axis: FrequencyAxis, hz: number): number {
  const w = WARPS[axis.scale];
  const lo = w.forward(axis.minHz);
  return (w.forward(hz) - lo) / (w.forward(axis.maxHz) - lo);
}

export function unitToFrequency(axis: FrequencyAxis, unit: number): number {
  const w = WARPS[axis.scale];
  const lo = w.forward(axis.minHz);
  return w.inverse(lo + unit * (w.forward(axis.maxHz) - lo));
}

const MAX_FREQUENCY_TICKS = 10;

/** Tick marks, always labelled in Hz. */
export function frequencyTicks(axis: FrequencyAxis): Tick[] {
  const step = niceStep(axis.maxHz - axis.minHz, MAX_FREQUENCY_TICKS);
  return multiplesIn(axis.minHz, axis.maxHz, step)
    .filter((hz) => hz > 0)
    .map((hz) => ({ value: hz, unit: frequencyToUnit(axis, hz), label: String(hz) }));
}

export function frequencyAxisTitle(axis: FrequencyAxis): string {
  return axis.scale === 'linear' ? 'Frequency (Hz)' : `Frequency (Hz, ${axis.scale} scale)`;
}
