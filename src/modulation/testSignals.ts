/**
 * Synthetic test signals for the modulation tests (imported by tests only).
 */

export interface Formant {
  readonly frequency: number;
  readonly bandwidth: number;
}

/** Synthetic /a/: F1 700, F2 1220, F3 2600 Hz. */
export const VOWEL_A: readonly Formant[] = [
  { frequency: 700, bandwidth: 80 },
  { frequency: 1220, bandwidth: 90 },
  { frequency: 2600, bandwidth: 120 },
];

/**
 * A synthetic vowel: a glottal pulse train at `f0` (Hz, constant or a
 * function of time in seconds) through cascaded second-order formant
 * resonators, peak-normalized to 0.5.
 */
export function syntheticVowel(options: {
  sampleRate: number;
  durationS: number;
  f0: number | ((t: number) => number);
  formants?: readonly Formant[];
}): Float32Array {
  const { sampleRate, durationS } = options;
  const formants = options.formants ?? VOWEL_A;
  const f0 = typeof options.f0 === 'number' ? (() => options.f0 as number) : options.f0;
  const n = Math.round(sampleRate * durationS);
  let signal: Float64Array<ArrayBufferLike> = new Float64Array(n);
  // Pulse train with a running phase so a gliding F0 stays smooth.
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += f0(i / sampleRate) / sampleRate;
    if (phase >= 1) {
      phase -= 1;
      signal[i] = 1;
    }
  }
  for (const f of formants) signal = resonate(signal, sampleRate, f);
  return normalize(signal, 0.5);
}

/** A band-limited sawtooth (harmonics up to `maxHz`), peak-normalized to 0.5. */
export function sawtooth(sampleRate: number, durationS: number, f0: number, maxHz = 5000): Float32Array {
  const n = Math.round(sampleRate * durationS);
  const out = new Float64Array(n);
  for (let h = 1; h * f0 <= maxHz; h++) {
    const w = (2 * Math.PI * h * f0) / sampleRate;
    for (let i = 0; i < n; i++) out[i] += Math.sin(w * i) / h;
  }
  return normalize(out, 0.5);
}

/** Deterministic white noise in [-amp, amp]. */
export function noise(n: number, amp: number, seed = 1): Float32Array {
  const out = new Float32Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out[i] = (s / 0xffffffff * 2 - 1) * amp;
  }
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export function rms(x: ArrayLike<number>, from = 0, to = x.length): number {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, to - from));
}

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Spectral envelope peaks of `x` by LPC (autocorrelation method), for
 * tests only: SPEC rules LPC out of the UI. Returns peak frequencies in Hz
 * in ascending order, from the roots' angles found by scanning the LPC
 * spectrum for local maxima.
 */
export function lpcPeaks(x: Float32Array, sampleRate: number, order: number, maxHz: number): number[] {
  // Pre-emphasis and a Hann window over the whole excerpt.
  const n = x.length;
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const pre = x[i] - (i > 0 ? 0.97 * x[i - 1] : 0);
    y[i] = pre * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  }
  const r = new Float64Array(order + 1);
  for (let lag = 0; lag <= order; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += y[i] * y[i - lag];
    r[lag] = s;
  }
  // Levinson-Durbin.
  let a = new Float64Array(order + 1);
  a[0] = 1;
  let err = r[0];
  for (let i = 1; i <= order; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / err;
    const next = a.slice();
    for (let j = 1; j < i; j++) next[j] = a[j] + k * a[i - j];
    next[i] = k;
    a = next;
    err *= 1 - k * k;
  }
  // Scan |1/A(e^jw)| on a 1 Hz grid for local maxima.
  const mags: number[] = [];
  for (let f = 0; f <= maxHz; f++) {
    const w = (2 * Math.PI * f) / sampleRate;
    let re = 0, im = 0;
    for (let j = 0; j <= order; j++) { re += a[j] * Math.cos(w * j); im -= a[j] * Math.sin(w * j); }
    mags.push(1 / Math.hypot(re, im));
  }
  const peaks: number[] = [];
  for (let f = 1; f < mags.length - 1; f++) if (mags[f] > mags[f - 1] && mags[f] >= mags[f + 1]) peaks.push(f);
  return peaks;
}

function resonate(x: Float64Array<ArrayBufferLike>, sampleRate: number, { frequency, bandwidth }: Formant): Float64Array {
  const c = -Math.exp((-2 * Math.PI * bandwidth) / sampleRate);
  const b = 2 * Math.exp((-Math.PI * bandwidth) / sampleRate) * Math.cos((2 * Math.PI * frequency) / sampleRate);
  const a = 1 - b - c;
  const y = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = a * x[i] + b * (i > 0 ? y[i - 1] : 0) + c * (i > 1 ? y[i - 2] : 0);
  return y;
}

function normalize(x: Float64Array<ArrayBufferLike>, peak: number): Float32Array {
  let max = 0;
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]));
  const out = new Float32Array(x.length);
  const g = max > 0 ? peak / max : 0;
  for (let i = 0; i < x.length; i++) out[i] = x[i] * g;
  return out;
}
