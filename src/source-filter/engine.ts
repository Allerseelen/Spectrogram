/**
 * The vowel synthesizer: one acoustic model behind both the display and the
 * sound. `snapshot` describes the spectra for a set of settings, and
 * `VowelSynthesizer` produces the samples. No DOM and no Web Audio.
 *
 * Additive synthesis: harmonic n is a sinusoid at n * F0 whose level is the
 * source level plus the filter gain, in dB.
 */
import { formantFrequencies, vocalTractFilter, type FormantFrequencies } from './filter';
import { DEFAULT_SETTINGS, type SettingId, type SynthSettings } from './settings';
import { closestVowels, type ReferenceVowel } from './vowels';

export * from './settings';
export type { FormantFrequencies } from './filter';
export { REFERENCE_VOWELS, type ReferenceVowel } from './vowels';

/** Harmonics stop here (or at 45% of a low sample rate). */
export const SYNTHESIS_LIMIT_HZ = 10_000;
/** Harmonics fade out from this fraction of the limit up to the limit. */
const FADE_START = 0.85;
/**
 * Fixed gain from snapshot levels to samples: a harmonic with an output level
 * of 0 dB is a sinusoid with an amplitude this many dB below full scale.
 */
export const OUTPUT_GAIN_DB = -14;

export interface Harmonic {
  /** 1 for the first harmonic (F0). */
  readonly number: number;
  readonly hz: number;
  /** Level in the glottal source spectrum, in dB. */
  readonly sourceDb: number;
  /** Level in the output spectrum, in dB. */
  readonly outputDb: number;
}

export interface FilterPoint {
  readonly hz: number;
  readonly gainDb: number;
}

export interface Snapshot {
  readonly settings: SynthSettings;
  readonly harmonics: readonly Harmonic[];
  readonly filterFunction: readonly FilterPoint[];
  /** F1, F2, and F3 in Hz at the current vocal tract length. */
  readonly formants: FormantFrequencies;
  /** The closest reference vowel, or the closest two when they are about equally close. */
  readonly closestVowels: readonly ReferenceVowel[];
}

/**
 * The spectrogram needs only one of this many samples. Nothing is synthesized
 * above 10 kHz, so leaving out the others loses nothing and adds no aliases.
 */
export function analysisDecimation(sampleRate: number): number {
  return 2 ** Math.max(0, Math.floor(Math.log2(sampleRate / (2.1 * SYNTHESIS_LIMIT_HZ))));
}

const toDb = (amplitude: number) => 20 * Math.log10(amplitude);
const fromDb = (db: number) => 10 ** (db / 20);
const sourceLevelDb = (s: SynthSettings, n: number) => s.intensityDb - s.tiltDbPerOctave * Math.log2(n);

/** Linear gain that fades harmonics out below the limit, so that none stops suddenly when F0 rises. */
function fade(hz: number, limitHz: number): number {
  const x = (hz / limitHz - FADE_START) / (1 - FADE_START);
  return x <= 0 ? 1 : x >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * x);
}

/** The filter function is sampled from 0 to 5000 Hz, the range of the display. */
const FILTER_MAX_HZ = 5000;
const FILTER_STEP_HZ = 10;

export function snapshot(settings: SynthSettings): Snapshot {
  const filter = vocalTractFilter(settings);
  const gain = { re: 0, im: 0 };
  const gainDb = (hz: number) => {
    filter(hz, gain);
    return toDb(Math.hypot(gain.re, gain.im));
  };
  const harmonics: Harmonic[] = [];
  for (let n = 1; n * settings.f0Hz < SYNTHESIS_LIMIT_HZ; n++) {
    const hz = n * settings.f0Hz;
    const sourceDb = sourceLevelDb(settings, n);
    harmonics.push({ number: n, hz, sourceDb, outputDb: sourceDb + gainDb(hz) + toDb(fade(hz, SYNTHESIS_LIMIT_HZ)) });
  }
  const filterFunction: FilterPoint[] = [];
  for (let hz = 0; hz <= FILTER_MAX_HZ; hz += FILTER_STEP_HZ) filterFunction.push({ hz, gainDb: gainDb(hz) });
  return {
    settings,
    harmonics,
    filterFunction,
    formants: formantFrequencies(settings),
    closestVowels: closestVowels(settings.f1RefHz, settings.f2RefHz),
  };
}

/** Samples between updates of the harmonics' levels; they are interpolated in between. */
const BLOCK = 64;
const SMOOTHING_S = 0.015;
const PLAY_FADE_S = 0.03;
/** Highest sample value the limiter lets through. */
const CEILING = 0.97;
/** The limiter holds longer than two periods of the lowest F0, so its gain is constant for a steady vowel. */
const LIMITER_HOLD_S = 0.05;
const LIMITER_RELEASE_S = 0.2;

const SETTING_IDS = Object.keys(DEFAULT_SETTINGS) as SettingId[];

/**
 * Generates the vowel continuously. New settings are approached over a few
 * tens of milliseconds, and every harmonic keeps its phase, so changes do not
 * click. It starts silent; `setPlaying(true)` fades the sound in.
 */
export class VowelSynthesizer {
  private readonly limitHz: number;
  private readonly smoothing: number;
  private readonly fadeStep: number;
  private readonly release: number;
  private target: SynthSettings;
  private current: SynthSettings;
  private settled = false;
  /** Phase of the first harmonic, in cycles; harmonic n is at n times this phase. */
  private phase = 0;
  private playTarget = 0;
  private playGain = 0;

  // Each harmonic is sine[n] * sin(n * phase) + cosine[n] * cos(n * phase).
  private sine: Float64Array;
  private cosine: Float64Array;
  private nextSine: Float64Array;
  private nextCosine: Float64Array;
  private count = 0;
  private nextCount = 0;

  // The limiter looks one block ahead: `pending` has been made but not output.
  private pending = new Float64Array(BLOCK);
  private incoming = new Float64Array(BLOCK);
  private readonly needed: Float64Array;
  private neededAt = 0;
  private limiterGain = 1;
  private readonly ready = new Float32Array(BLOCK);
  private readAt = BLOCK;

  constructor(private readonly sampleRate: number, settings: SynthSettings) {
    this.limitHz = Math.min(SYNTHESIS_LIMIT_HZ, 0.45 * sampleRate);
    this.smoothing = 1 - Math.exp(-BLOCK / (SMOOTHING_S * sampleRate));
    this.fadeStep = BLOCK / (PLAY_FADE_S * sampleRate);
    this.release = Math.exp(BLOCK / (LIMITER_RELEASE_S * sampleRate));
    this.needed = new Float64Array(Math.ceil((LIMITER_HOLD_S * sampleRate) / BLOCK)).fill(1);
    this.target = settings;
    this.current = settings;
    const capacity = Math.ceil(SYNTHESIS_LIMIT_HZ / 50) + 1;
    this.sine = new Float64Array(capacity);
    this.cosine = new Float64Array(capacity);
    this.nextSine = new Float64Array(capacity);
    this.nextCosine = new Float64Array(capacity);
    this.levelHarmonics();
    this.sine.set(this.nextSine);
    this.cosine.set(this.nextCosine);
    this.count = this.nextCount;
  }

  update(settings: SynthSettings): void {
    this.target = settings;
    this.settled = false;
  }

  setPlaying(playing: boolean): void {
    this.playTarget = playing ? 1 : 0;
  }

  /** True once `setPlaying(false)` has faded the sound out completely. */
  get silent(): boolean {
    return this.playTarget === 0 && this.playGain === 0;
  }

  /** How much the safety limiter lowers the output now: 0 dB when it does nothing. */
  get limiterDb(): number {
    return toDb(this.limiterGain);
  }

  /** Fill `out` with the next samples. */
  render(out: Float32Array): void {
    for (let i = 0; i < out.length; ) {
      if (this.readAt === BLOCK) this.produceBlock();
      const n = Math.min(out.length - i, BLOCK - this.readAt);
      out.set(this.ready.subarray(this.readAt, this.readAt + n), i);
      this.readAt += n;
      i += n;
    }
  }

  private produceBlock(): void {
    this.synthesize(this.incoming);
    let peak = 0;
    for (const v of this.incoming) peak = Math.max(peak, Math.abs(v));
    this.needed[this.neededAt] = peak > CEILING ? CEILING / peak : 1;
    this.neededAt = (this.neededAt + 1) % this.needed.length;

    // The gain at each end of a block is at most what the blocks on both sides
    // need, so the line between them never lets a sample pass the ceiling.
    const from = this.limiterGain;
    let to = Math.min(1, from * this.release);
    for (const g of this.needed) if (g < to) to = g;
    for (let i = 0; i < BLOCK; i++) this.ready[i] = this.pending[i] * (from + ((to - from) * (i + 1)) / BLOCK);
    this.limiterGain = to;
    [this.pending, this.incoming] = [this.incoming, this.pending];
    this.readAt = 0;
  }

  private synthesize(out: Float64Array): void {
    const f0From = this.current.f0Hz;
    const changing = !this.settled;
    if (changing) {
      this.approachTarget();
      this.levelHarmonics();
    }
    const f0Step = (this.current.f0Hz - f0From) / BLOCK;
    const { sine, cosine, nextSine, nextCosine, sampleRate } = this;
    const count = Math.max(this.count, this.nextCount);
    const playFrom = this.playGain;
    const playTo = playFrom + Math.min(this.fadeStep, Math.max(-this.fadeStep, this.playTarget - playFrom));
    const scale = fromDb(OUTPUT_GAIN_DB);

    for (let i = 0; i < BLOCK; i++) {
      this.phase += (f0From + f0Step * (i + 1)) / sampleRate;
      if (this.phase >= 1) this.phase -= 1;
      const t = changing ? (i + 1) / BLOCK : 0;
      // sin and cos of n * phase by recurrence, one rotation per harmonic.
      const s1 = Math.sin(2 * Math.PI * this.phase);
      const c1 = Math.cos(2 * Math.PI * this.phase);
      let s = 0;
      let c = 1;
      let sum = 0;
      for (let n = 1; n <= count; n++) {
        const next = s * c1 + c * s1;
        c = c * c1 - s * s1;
        s = next;
        sum += (sine[n] + (nextSine[n] - sine[n]) * t) * s + (cosine[n] + (nextCosine[n] - cosine[n]) * t) * c;
      }
      out[i] = sum * scale * (playFrom + ((playTo - playFrom) * (i + 1)) / BLOCK);
    }
    this.playGain = playTo;
    if (changing) {
      [this.sine, this.nextSine] = [nextSine, sine];
      [this.cosine, this.nextCosine] = [nextCosine, cosine];
      this.count = this.nextCount;
    }
  }

  private approachTarget(): void {
    const next: Record<SettingId, number> = { ...this.current };
    this.settled = true;
    for (const id of SETTING_IDS) {
      const target = this.target[id];
      const value = this.current[id] + (target - this.current[id]) * this.smoothing;
      if (Math.abs(target - value) > 1e-4 * Math.max(1, Math.abs(target))) {
        next[id] = value;
        this.settled = false;
      } else {
        next[id] = target;
      }
    }
    this.current = next;
  }

  /** Set `nextSine`, `nextCosine`, and `nextCount` from the current settings. */
  private levelHarmonics(): void {
    const { current, limitHz } = this;
    const filter = vocalTractFilter(current);
    const gain = { re: 0, im: 0 };
    let n = 1;
    for (; n < this.nextSine.length && n * current.f0Hz < limitHz; n++) {
      const hz = n * current.f0Hz;
      const amplitude = fromDb(sourceLevelDb(current, n)) * fade(hz, limitHz);
      filter(hz, gain);
      this.nextSine[n] = gain.re * amplitude;
      this.nextCosine[n] = gain.im * amplitude;
    }
    this.nextCount = n - 1;
    this.nextSine.fill(0, n);
    this.nextCosine.fill(0, n);
  }
}
