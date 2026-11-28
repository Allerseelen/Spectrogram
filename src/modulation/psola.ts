import { MAX_PERIOD_S, type PitchMarks } from './pitchMarks';

export interface PsolaFactors {
  /** Output F0 / input F0 (2 = one octave up). */
  readonly pitchFactor: number;
  /**
   * Output length / input length. Not capped (Praat caps at 3): the
   * Formant Dispersion Scale needs up to 4.
   */
  readonly durationFactor: number;
}

export interface PsolaOptions {
  /**
   * Largest gap, in samples, between two marks of one voiced run. Defaults
   * to `MAX_PERIOD_S` at `sampleRate`. The Formant Dispersion Scale relabels
   * the sample rate, but which marks form a run is a property of the source.
   */
  readonly maxMarkGap?: number;
}

/** Unvoiced pseudo-periods are drawn from this range (Praat), so noise does not turn into a buzz. */
const UNVOICED_PERIOD_S: readonly [number, number] = [0.008, 0.012];

/**
 * Time-domain PSOLA (Praat's `Sound_Point_Pitch_Duration_to_Sound`, with a
 * constant pitch and duration factor). Walks the output in steps of one
 * target period; each step copies the grain around the nearest analysis
 * mark (two periods, rising over the period before it and falling over the
 * period after) to the output position. Unvoiced stretches are copied in
 * Hann grains of random 8-12 ms pseudo-periods, time-mapped only.
 *
 * Overlapping grains are divided by the window sum where it exceeds 1, so
 * raising F0 does not raise the level. Deterministic: the same input gives
 * the same output. `sampleRate` sets the unvoiced pseudo-periods (and the
 * default `maxMarkGap`).
 */
export function psola(
  samples: Float32Array,
  sampleRate: number,
  marks: PitchMarks,
  factors: PsolaFactors,
  options: PsolaOptions = {},
): Float32Array {
  const { pitchFactor, durationFactor } = factors;
  if (!(pitchFactor > 0) || !(durationFactor > 0)) throw new Error('PSOLA factors must be positive');
  const outLength = Math.round(samples.length * durationFactor);
  const out = new Float64Array(outLength);
  const windowSum = new Float64Array(outLength);
  const maxPeriod = options.maxMarkGap ?? MAX_PERIOD_S * sampleRate;
  const n = marks.length;
  const linkedLeft = (i: number) => i > 0 && marks[i] - marks[i - 1] <= maxPeriod;
  const linkedRight = (i: number) => i < n - 1 && marks[i + 1] - marks[i] <= maxPeriod;
  let seed = 12345;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000;

  const add = (src: number, dst: number, w: number) => {
    if (dst < 0 || dst >= outLength || src < 0 || src >= samples.length) return;
    out[dst] += samples[src] * w;
    windowSum[dst] += w;
  };

  let ts = 0;
  while (ts < outLength) {
    const tsrc = ts / durationFactor;
    const voiced = voicedAt(tsrc);
    if (voiced) {
      const { mark: i, period } = voiced;
      const a = marks[i];
      const left = linkedLeft(i) ? a - marks[i - 1] : linkedRight(i) ? marks[i + 1] - a : Math.round(period);
      const right = linkedRight(i) ? marks[i + 1] - a : left;
      const centre = Math.round(ts);
      for (let j = 1; j <= left; j++) add(a - left + j, centre - left + j, 0.5 - 0.5 * Math.cos((Math.PI * j) / left));
      for (let j = 1; j < right; j++) add(a + j, centre + j, 0.5 + 0.5 * Math.cos((Math.PI * j) / right));
      ts += period / pitchFactor;
    } else {
      const [lo, hi] = UNVOICED_PERIOD_S;
      const p = Math.max(1, Math.round(sampleRate * (lo + (hi - lo) * random())));
      const src = Math.round(tsrc);
      const centre = Math.round(ts);
      for (let j = -p + 1; j < p; j++) add(src + j, centre + j, 0.5 + 0.5 * Math.cos((Math.PI * j) / p));
      ts += p;
    }
  }

  const y = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) y[i] = out[i] / Math.max(1, windowSum[i]);
  return y;

  /**
   * The nearest analysis mark and local period when input position `t` is
   * voiced: between two linked marks, or within half a period beyond the
   * first or last mark of a run.
   */
  function voicedAt(t: number): { mark: number; period: number } | null {
    // j = last mark at or before t.
    let lo = 0, hi = n - 1, j = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (marks[mid] <= t) { j = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (j >= 0 && linkedRight(j)) {
      const period = marks[j + 1] - marks[j];
      return { mark: t - marks[j] < marks[j + 1] - t ? j : j + 1, period };
    }
    if (j >= 0 && linkedLeft(j)) {
      const period = marks[j] - marks[j - 1];
      if (t - marks[j] <= period / 2) return { mark: j, period };
    }
    if (j + 1 < n && linkedRight(j + 1)) {
      const period = marks[j + 2] - marks[j + 1];
      if (marks[j + 1] - t <= period / 2) return { mark: j + 1, period };
    }
    return null;
  }
}
