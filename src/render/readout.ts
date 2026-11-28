import type { Spectrogram } from '../dsp/spectrogram';
import { unitToFrequency, type FrequencyAxis } from './frequencyAxis';

/** Where a Spectrogram is drawn: its size in CSS pixels and what it shows. */
export interface ReadoutPlot {
  readonly width: number;
  readonly height: number;
  /** Time at the left edge (0 unless zoomed). */
  readonly startS: number;
  /** Time at the right edge. */
  readonly endS: number;
  readonly frequencyAxis: FrequencyAxis;
}

/** What the cursor points at on a Spectrogram (SPEC §7). */
export interface Readout {
  readonly timeS: number;
  readonly frequencyHz: number;
  readonly levelDb: number | null;
}

/**
 * Time, frequency and level at point (`x`, `y`) of a Spectrogram drawn in
 * `plot`, in CSS pixels from the plot's top-left corner; null outside the
 * plot. Frequency follows
 * the axis's scale, the same mapping the axis labels use.
 *
 * The level is the nearest frame's, interpolated linearly between FFT bins,
 * in dB relative to a full-scale sine (as stored in the Spectrogram). It is
 * null where nothing was analyzed: no Spectrogram, past the end of the
 * Recording, or above Nyquist.
 */
export function readoutAt(spec: Spectrogram | null, plot: ReadoutPlot, x: number, y: number): Readout | null {
  if (x < 0 || x > plot.width || y < 0 || y > plot.height) return null;
  const timeS = plot.startS + (x / plot.width) * (plot.endS - plot.startS);
  const frequencyHz = unitToFrequency(plot.frequencyAxis, 1 - y / plot.height);
  return { timeS, frequencyHz, levelDb: spec ? levelAt(spec, timeS, frequencyHz) : null };
}

function levelAt(spec: Spectrogram, timeS: number, frequencyHz: number): number | null {
  if (timeS < 0 || timeS >= spec.duration) return null;
  const bin = frequencyHz / spec.binHz;
  if (bin < 0 || bin > spec.binCount - 1) return null;
  const levels = spec.frame(Math.min(spec.frameCount - 1, Math.round(timeS / spec.timeStep)));
  const k = Math.floor(bin);
  const frac = bin - k;
  return k + 1 < spec.binCount ? levels[k] * (1 - frac) + levels[k + 1] * frac : levels[k];
}

/** Readout lines for display: "0.750 s", "1000 Hz" (plain Hz, as on the axis), "-6.0 dB" when there is a level. */
export function formatReadout(readout: Readout): string[] {
  const lines = [`${readout.timeS.toFixed(3)} s`, `${Math.round(readout.frequencyHz)} Hz`];
  if (readout.levelDb !== null) lines.push(`${readout.levelDb.toFixed(1)} dB`);
  return lines;
}
