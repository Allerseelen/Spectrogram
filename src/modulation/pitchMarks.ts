import type { PitchTrack } from './pitch';

/**
 * Glottal pulse positions ("pitch marks", Praat's PointProcess): sample
 * indices in ascending order, one per period in voiced stretches. Two
 * neighbouring marks at most `MAX_PERIOD_S` apart belong to the same
 * voiced run; a wider gap is unvoiced.
 */
export type PitchMarks = Int32Array;

/** Longest period that still counts as voiced between two marks (Praat's MAX_T). */
export const MAX_PERIOD_S = 0.02;

/**
 * Place pitch marks from the signal and its pitch track (after Praat's
 * `Sound_Pitch_to_PointProcess_cc`). Each voiced stretch of the track is
 * seeded at its middle on the strongest peak within one period; marks then
 * propagate outwards one predicted period at a time, each placed where the
 * waveform best cross-correlates with the previous period and snapped to
 * the extremum of the seed's polarity.
 */
export function pitchMarks(samples: Float32Array, sampleRate: number, pitch: PitchTrack): PitchMarks {
  const marks: number[] = [];
  for (const [startS, endS] of voicedStretches(pitch)) {
    const start = Math.max(0, Math.round(startS * sampleRate));
    const end = Math.min(samples.length - 1, Math.round(endS * sampleRate));
    const period = (i: number) => sampleRate / f0At(pitch, i / sampleRate);

    // Seed: the strongest sample within one period around the middle.
    const middle = Math.round((start + end) / 2);
    const p0 = period(middle);
    let seed = middle;
    for (let i = Math.max(start, Math.round(middle - p0 / 2)); i <= Math.min(end, Math.round(middle + p0 / 2)); i++) {
      if (Math.abs(samples[i]) > Math.abs(samples[seed])) seed = i;
    }
    const polarity = samples[seed] < 0 ? -1 : 1;

    const stretch = [seed];
    for (const direction of [1, -1]) {
      let mark = seed;
      for (;;) {
        const p = period(mark);
        const next = nextMark(samples, mark, p, direction, polarity);
        if (next < start || next > end) break;
        if (direction > 0) stretch.push(next);
        else stretch.unshift(next);
        mark = next;
      }
    }
    // Stretches are visited in time order; drop any overlap at a boundary.
    for (const m of stretch) if (marks.length === 0 || m > marks[marks.length - 1]) marks.push(m);
  }
  return Int32Array.from(marks);
}

/**
 * The mark one period after (direction 1) or before (direction -1) `mark`:
 * the best normalized cross-correlation with the period around `mark`
 * within ±0.3 periods of the prediction, then the nearest extremum.
 */
function nextMark(x: Float32Array, mark: number, period: number, direction: number, polarity: number): number {
  const half = Math.max(1, Math.round(period / 2));
  const predicted = Math.round(mark + direction * period);
  const reach = Math.max(1, Math.round(0.3 * period));
  let best = predicted;
  let bestScore = -Infinity;
  for (let c = predicted - reach; c <= predicted + reach; c++) {
    let dot = 0, energyA = 0, energyB = 0;
    for (let j = -half; j <= half; j++) {
      const a = x[mark + j] ?? 0;
      const b = x[c + j] ?? 0;
      dot += a * b; energyA += a * a; energyB += b * b;
    }
    const score = dot / Math.sqrt(energyA * energyB + 1e-20);
    if (score > bestScore) { bestScore = score; best = c; }
  }
  const snap = Math.max(1, Math.round(0.1 * period));
  let peak = best;
  for (let i = best - snap; i <= best + snap; i++) {
    if (i >= 0 && i < x.length && polarity * x[i] > polarity * x[peak]) peak = i;
  }
  return peak;
}

/** [start, end] in seconds of each run of voiced frames, each frame covering ±timeStep/2. */
function voicedStretches(pitch: PitchTrack): [number, number][] {
  const out: [number, number][] = [];
  const half = pitch.timeStep / 2;
  let first = -1;
  for (let i = 0; i <= pitch.f0.length; i++) {
    const voiced = i < pitch.f0.length && pitch.f0[i] > 0;
    if (voiced && first < 0) first = i;
    if (!voiced && first >= 0) {
      out.push([pitch.times[first] - half, pitch.times[i - 1] + half]);
      first = -1;
    }
  }
  return out;
}

/** F0 at `t`, linearly interpolated in period between voiced frames, held at the ends. */
function f0At(pitch: PitchTrack, t: number): number {
  const { times, f0, timeStep } = pitch;
  const pos = (t - times[0]) / timeStep;
  const i = Math.max(0, Math.min(times.length - 1, Math.floor(pos)));
  const j = Math.min(times.length - 1, i + 1);
  const a = f0[i] > 0 ? f0[i] : f0[j];
  const b = f0[j] > 0 ? f0[j] : a;
  if (!(a > 0)) return 100;
  const w = Math.max(0, Math.min(1, pos - i));
  return 1 / ((1 - w) / a + w / b);
}
