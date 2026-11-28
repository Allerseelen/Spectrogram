import { FFT, nextPowerOfTwo } from '../dsp/fft';

/**
 * A measured F0 contour: one value per frame, 0 where the frame is unvoiced.
 * Frame i is centred at `times[i]` seconds; frames are `timeStep` apart.
 */
export interface PitchTrack {
  readonly timeStep: number;
  readonly times: Float64Array;
  readonly f0: Float64Array;
}

/** Praat "To Pitch (ac)" parameters; the defaults are Praat's. */
export interface PitchOptions {
  /** Lowest F0 to look for, Hz. Also sets the window (3 periods) and the time step. */
  readonly floor: number;
  /** Highest F0 to look for, Hz. */
  readonly ceiling: number;
  /** Seconds between frames; 0 = 0.75 / floor (Praat's auto value). */
  readonly timeStep: number;
  readonly maxCandidates: number;
  readonly silenceThreshold: number;
  readonly voicingThreshold: number;
  readonly octaveCost: number;
  readonly octaveJumpCost: number;
  readonly voicedUnvoicedCost: number;
}

export const DEFAULT_PITCH_OPTIONS: PitchOptions = {
  floor: 75,
  ceiling: 600,
  timeStep: 0,
  maxCandidates: 15,
  silenceThreshold: 0.03,
  voicingThreshold: 0.45,
  octaveCost: 0.01,
  octaveJumpCost: 0.35,
  voicedUnvoicedCost: 0.14,
};

/** Limits for a shifted search range: the window (3 / floor) and lag resolution stay workable. */
const MIN_FLOOR_HZ = 20;
const MAX_CEILING_HZ = 2400;

/**
 * The F0 search range for audio whose F0 was shifted by `f0ShiftCents`
 * from a voice in the default range (a Derived Track, SPEC §9): the
 * default floor and ceiling times 2^(cents/1200), clamped to 20-2400 Hz.
 */
export function f0SearchRange(f0ShiftCents: number): Pick<PitchOptions, 'floor' | 'ceiling'> {
  const ratio = 2 ** (f0ShiftCents / 1200);
  return {
    floor: Math.max(MIN_FLOOR_HZ, DEFAULT_PITCH_OPTIONS.floor * ratio),
    ceiling: Math.min(MAX_CEILING_HZ, DEFAULT_PITCH_OPTIONS.ceiling * ratio),
  };
}

/** The analysis rate: pitch is tracked on a low-passed, decimated copy. */
const MIN_ANALYSIS_RATE = 10000;

interface Candidate {
  /** Hz; 0 = the unvoiced candidate. */
  readonly f0: number;
  readonly strength: number;
}

/**
 * Track F0 with Boersma's (1993) autocorrelation method, as Praat's
 * "To Pitch (ac)": per frame, the Hann-windowed autocorrelation divided by
 * the window's own autocorrelation gives voiced candidates (with an octave
 * cost favouring higher F0) next to one unvoiced candidate; a Viterbi pass
 * then picks the path with the fewest octave jumps and voicing flips.
 * Peaks are refined by parabolic interpolation (Praat uses sinc).
 */
export function trackPitch(samples: Float32Array, sampleRate: number, options: Partial<PitchOptions> = {}): PitchTrack {
  const o = { ...DEFAULT_PITCH_OPTIONS, ...options };
  const timeStep = o.timeStep > 0 ? o.timeStep : 0.75 / o.floor;

  const factor = Math.max(1, Math.floor(sampleRate / MIN_ANALYSIS_RATE));
  const x = decimate(samples, factor);
  const fs = sampleRate / factor;

  const windowLength = Math.round((3 / o.floor) * fs);
  const durationS = samples.length / sampleRate;
  const frameCount = x.length >= windowLength ? Math.floor((durationS - windowLength / fs) / timeStep) + 1 : 0;
  const t0 = (durationS - (frameCount - 1) * timeStep) / 2;
  const times = new Float64Array(frameCount);
  for (let i = 0; i < frameCount; i++) times[i] = t0 + i * timeStep;
  if (frameCount === 0) return { timeStep, times, f0: new Float64Array(0) };

  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i];
  mean /= x.length;
  let globalPeak = 0;
  for (let i = 0; i < x.length; i++) globalPeak = Math.max(globalPeak, Math.abs(x[i] - mean));

  const minLag = Math.max(2, Math.floor(fs / o.ceiling));
  const maxLag = Math.min(Math.ceil(fs / o.floor), Math.floor(windowLength / 2));
  const fft = new FFT(nextPowerOfTwo(windowLength + maxLag + 1));
  const window = new Float64Array(windowLength);
  for (let i = 0; i < windowLength; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / windowLength);
  const windowAc = autocorrelation(fft, window, maxLag + 1);

  const frame = new Float64Array(windowLength);
  const candidates: Candidate[][] = [];
  for (const t of times) {
    const start = Math.round(t * fs - windowLength / 2);
    let localMean = 0;
    for (let i = 0; i < windowLength; i++) localMean += x[start + i] ?? 0;
    localMean /= windowLength;
    let localPeak = 0;
    for (let i = 0; i < windowLength; i++) {
      const v = (x[start + i] ?? 0) - localMean;
      localPeak = Math.max(localPeak, Math.abs(v));
      frame[i] = v * window[i];
    }
    const ac = autocorrelation(fft, frame, maxLag + 2);
    const list: Candidate[] = [{
      f0: 0,
      strength: o.voicingThreshold
        + Math.max(0, 2 - (globalPeak > 0 ? localPeak / globalPeak : 0) / (o.silenceThreshold / (1 + o.voicingThreshold))),
    }];
    if (ac[0] > 0) {
      const r = new Float64Array(maxLag + 2);
      for (let lag = 0; lag <= maxLag + 1; lag++) r[lag] = ac[lag] / ac[0] / (windowAc[Math.min(lag, maxLag)] / windowAc[0]);
      const voiced: Candidate[] = [];
      for (let lag = minLag; lag <= maxLag; lag++) {
        if (!(r[lag] > r[lag - 1] && r[lag] >= r[lag + 1]) || r[lag] <= 0) continue;
        const { offset, peak } = parabolicPeak(r[lag - 1], r[lag], r[lag + 1]);
        const tau = (lag + offset) / fs;
        voiced.push({ f0: 1 / tau, strength: Math.min(peak, 1) - o.octaveCost * Math.log2(o.floor * tau) });
      }
      voiced.sort((a, b) => b.strength - a.strength);
      list.push(...voiced.slice(0, o.maxCandidates - 1));
    }
    candidates.push(list);
  }

  return { timeStep, times, f0: viterbi(candidates, o, 0.01 / timeStep) };
}

/** The best path through the frames' candidates (Boersma 1993, eq. 27). */
function viterbi(frames: Candidate[][], o: PitchOptions, costScale: number): Float64Array {
  const transition = (a: number, b: number) => {
    if (a === 0 && b === 0) return 0;
    if (a === 0 || b === 0) return o.voicedUnvoicedCost * costScale;
    return o.octaveJumpCost * Math.abs(Math.log2(a / b)) * costScale;
  };
  let score = frames[0].map((c) => c.strength);
  const back: Int32Array[] = [new Int32Array(frames[0].length)];
  for (let i = 1; i < frames.length; i++) {
    const prev = frames[i - 1];
    const cur = frames[i];
    const nextScore: number[] = [];
    const from = new Int32Array(cur.length);
    for (let j = 0; j < cur.length; j++) {
      let best = -Infinity;
      for (let k = 0; k < prev.length; k++) {
        const s = score[k] - transition(prev[k].f0, cur[j].f0);
        if (s > best) { best = s; from[j] = k; }
      }
      nextScore.push(best + cur[j].strength);
    }
    score = nextScore;
    back.push(from);
  }
  const f0 = new Float64Array(frames.length);
  let j = score.indexOf(Math.max(...score));
  for (let i = frames.length - 1; i >= 0; i--) {
    f0[i] = frames[i][j].f0;
    j = back[i][j];
  }
  return f0;
}

/** Autocorrelation of `x` (zero-padded to the FFT size) for lags 0..count-1. */
function autocorrelation(fft: FFT, x: Float64Array, count: number): Float64Array {
  const re = new Float64Array(fft.size);
  const im = new Float64Array(fft.size);
  re.set(x);
  fft.transform(re, im);
  for (let i = 0; i < fft.size; i++) {
    re[i] = re[i] * re[i] + im[i] * im[i];
    im[i] = 0;
  }
  fft.transform(re, im); // the power spectrum is real and even, so a forward FFT inverts it
  return re.slice(0, count);
}

function parabolicPeak(left: number, centre: number, right: number): { offset: number; peak: number } {
  const denom = left - 2 * centre + right;
  if (denom >= 0) return { offset: 0, peak: centre };
  const offset = (0.5 * (left - right)) / denom;
  return { offset, peak: centre - 0.25 * (left - right) * offset };
}

/** Low-pass (windowed sinc) and keep every `factor`-th sample. */
function decimate(x: Float32Array, factor: number): Float64Array {
  if (factor === 1) return Float64Array.from(x);
  const half = 16 * factor;
  const cutoff = 0.45 / factor; // cycles per input sample
  const taps = new Float64Array(2 * half + 1);
  for (let i = -half; i <= half; i++) {
    const sinc = i === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * i) / (Math.PI * i);
    const blackman = 0.42 + 0.5 * Math.cos((Math.PI * i) / half) + 0.08 * Math.cos((2 * Math.PI * i) / half);
    taps[i + half] = sinc * blackman;
  }
  const out = new Float64Array(Math.floor(x.length / factor));
  for (let n = 0; n < out.length; n++) {
    const centre = n * factor;
    let s = 0;
    const lo = Math.max(0, centre - half);
    const hi = Math.min(x.length - 1, centre + half);
    for (let i = lo; i <= hi; i++) s += x[i] * taps[i - centre + half];
    out[n] = s;
  }
  return out;
}
