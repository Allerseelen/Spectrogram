import { FREQUENCY_SCALES, hzToScale, scaleToHz, type FrequencyScaleId } from './frequencyScales';
import { multiplesIn, niceStep, type Tick } from './ticks';

export type { FrequencyScaleId } from './frequencyScales';

/** Stack-wide frequency axis (SPEC §5): a scale and a range in Hz. */
export interface FrequencyAxis {
  readonly scale: FrequencyScaleId;
  readonly minHz: number;
  readonly maxHz: number;
}

export const MIN_FREQUENCY_HZ = 20;
export const DEFAULT_FREQUENCY_AXIS: FrequencyAxis = { scale: 'linear', minHz: 20, maxHz: 10000 };

export const FREQUENCY_PRESETS: ReadonlyArray<{ readonly label: string; readonly minHz: number; readonly maxHz: number }> = [
  { label: '20 – 500 Hz', minHz: 20, maxHz: 500 }, // F0 and the lowest harmonics
  { label: '20 Hz – 5 kHz', minHz: 20, maxHz: 5000 }, // vowel formants
  { label: '20 Hz – 10 kHz', minHz: 20, maxHz: 10000 },
];

/**
 * The axis with an edited range. A min below 20 Hz is raised to 20 Hz (Log,
 * Bark and Mel need it above 0). If max is not above min, or either value is
 * not a number, the axis is returned unchanged.
 */
export function withFrequencyRange(axis: FrequencyAxis, minHz: number, maxHz: number): FrequencyAxis {
  if (!Number.isFinite(minHz) || !Number.isFinite(maxHz)) return axis;
  const min = Math.max(MIN_FREQUENCY_HZ, minHz);
  if (maxHz <= min) return axis;
  return { ...axis, minHz: min, maxHz };
}

/**
 * Position of `hz` on the axis: 0 at minHz (bottom), 1 at maxHz (top),
 * spaced by the axis's scale. Pixel y (top = 0) is `plotHeight * (1 - unit)`.
 */
export function frequencyToUnit(axis: FrequencyAxis, hz: number): number {
  const lo = hzToScale(axis.scale, axis.minHz);
  return (hzToScale(axis.scale, hz) - lo) / (hzToScale(axis.scale, axis.maxHz) - lo);
}

/** Inverse of `frequencyToUnit`: the frequency at a position along the axis (hover readout). */
export function unitToFrequency(axis: FrequencyAxis, unit: number): number {
  const lo = hzToScale(axis.scale, axis.minHz);
  return scaleToHz(axis.scale, lo + unit * (hzToScale(axis.scale, axis.maxHz) - lo));
}

const MAX_FREQUENCY_TICKS = 10;
/** Closest two frequency labels may sit, in CSS pixels (labels are 15 px tall). */
export const MIN_TICK_SPACING_PX = 24;
/** Skip candidate steps that would need more multiples than this inside the range. */
const MAX_CANDIDATES_PER_STEP = 2000;

/**
 * Tick marks, always labelled in Hz and positioned by the axis's scale, for a
 * plot `heightPx` tall. No two ticks are closer than `minSpacingPx`.
 *
 * Linear: evenly spaced 1/2/5 steps. Log, Bark, Mel: round Hz values chosen
 * greedily, roundest first (multiples of 10 kHz, then 5 kHz, 2 kHz, 1 kHz,
 * 500 Hz, ...), so labels are dense where the scale stretches low
 * frequencies and sparse where it compresses high ones. A value is only a
 * candidate where its own step is itself at least half the spacing wide
 * there, which keeps odd values such as 7100 Hz from filling a gap among
 * round ones.
 */
export function frequencyTicks(axis: FrequencyAxis, heightPx = 400, minSpacingPx = MIN_TICK_SPACING_PX): Tick[] {
  const tick = (hz: number): Tick => ({ value: hz, unit: frequencyToUnit(axis, hz), label: String(hz) });
  if (axis.scale === 'linear') {
    const maxTicks = Math.max(1, Math.min(MAX_FREQUENCY_TICKS, Math.floor(heightPx / minSpacingPx)));
    const step = niceStep(axis.maxHz - axis.minHz, maxTicks);
    return multiplesIn(axis.minHz, axis.maxHz, step).filter((hz) => hz > 0).map(tick);
  }

  const minGap = minSpacingPx / heightPx;
  const seen = new Set<number>();
  const accepted: Tick[] = [];
  for (const step of niceStepsDescending(axis.maxHz)) {
    if ((axis.maxHz - axis.minHz) / step > MAX_CANDIDATES_PER_STEP) break;
    for (const hz of multiplesIn(axis.minHz, axis.maxHz, step)) {
      if (seen.has(hz)) continue; // already tried with a rounder step
      seen.add(hz);
      const t = tick(hz);
      if (frequencyToUnit(axis, hz + step) - t.unit < minGap / 2) continue;
      if (accepted.some((a) => Math.abs(a.unit - t.unit) < minGap)) continue;
      accepted.push(t);
    }
  }
  return accepted.sort((a, b) => a.value - b.value);
}

/** 1/2/5 x 10^n steps from the first power of ten at or above `maxHz` down to 1 Hz. */
function niceStepsDescending(maxHz: number): number[] {
  const steps: number[] = [];
  for (let p = Math.ceil(Math.log10(maxHz)); p >= 0; p--) steps.push(10 ** p, ...(p > 0 ? [5 * 10 ** (p - 1), 2 * 10 ** (p - 1)] : []));
  return steps;
}

/** "Frequency (Hz)" on the linear scale, otherwise e.g. "Frequency (Hz, Bark scale)". */
export function frequencyAxisTitle(axis: FrequencyAxis): string {
  if (axis.scale === 'linear') return 'Frequency (Hz)';
  const name = FREQUENCY_SCALES.find((s) => s.id === axis.scale)?.name ?? axis.scale;
  return `Frequency (Hz, ${name} scale)`;
}
