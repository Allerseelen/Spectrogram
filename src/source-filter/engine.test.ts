import { describe, expect, it } from 'vitest';
import { FFT } from '../dsp/fft';
import {
  DEFAULT_SETTINGS,
  OUTPUT_GAIN_DB,
  REFERENCE_VOWELS,
  SETTING_RANGES,
  VowelSynthesizer,
  analysisDecimation,
  allowedRange,
  snapshot,
  withSetting,
  type SettingId,
  type Snapshot,
  type SynthSettings,
} from './engine';

const SAMPLE_RATE = 48_000;
const UNIFORM_TUBE = DEFAULT_SETTINGS;

function settings(changes: Partial<SynthSettings> = {}): SynthSettings {
  return { ...DEFAULT_SETTINGS, ...changes };
}

/** A synthesizer that has faded in and settled. */
function playing(s: SynthSettings, sampleRate = SAMPLE_RATE): VowelSynthesizer {
  const synth = new VowelSynthesizer(sampleRate, s);
  synth.setPlaying(true);
  render(synth, 0.3, sampleRate);
  return synth;
}

function render(synth: VowelSynthesizer, seconds: number, sampleRate = SAMPLE_RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < out.length; i += 128) synth.render(out.subarray(i, i + 128));
  return out;
}

/** Amplitude spectrum in dB re a full-scale sine, with a window whose sidelobes are below -90 dB. */
function spectrum(samples: Float32Array, sampleRate = SAMPLE_RATE): { db: Float64Array; binHz: number } {
  const n = 2 ** Math.floor(Math.log2(samples.length));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = (2 * Math.PI * i) / n;
    const w = 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x);
    sum += w;
    re[i] = samples[i] * w;
  }
  new FFT(n).transform(re, im);
  const db = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) db[k] = 20 * Math.log10((2 * Math.hypot(re[k], im[k])) / sum + 1e-12);
  return { db, binHz: sampleRate / n };
}

/** Level of one sinusoid, measured by correlation with sine and cosine over whole periods of F0. */
function levelAt(samples: Float32Array, hz: number, f0: number): number {
  const length = Math.round((Math.floor((samples.length / SAMPLE_RATE) * f0) / f0) * SAMPLE_RATE);
  let s = 0;
  let c = 0;
  for (let i = 0; i < length; i++) {
    const p = (2 * Math.PI * hz * i) / SAMPLE_RATE;
    s += samples[i] * Math.sin(p);
    c += samples[i] * Math.cos(p);
  }
  return 20 * Math.log10((2 * Math.hypot(s, c)) / length);
}

const gainAt = (s: Snapshot, hz: number) => s.filterFunction.find((p) => p.hz === hz)!.gainDb;

/** Local maxima of the filter function. */
function peaks(s: Snapshot) {
  const f = s.filterFunction;
  return f.filter((p, i) => i > 0 && i < f.length - 1 && p.gainDb > f[i - 1].gainDb && p.gainDb >= f[i + 1].gainDb);
}

describe('the sound', () => {
  it.each([
    ['uniform tube', settings()],
    ['/i/', settings({ f1RefHz: 282, f2RefHz: 2296 })],
    ['/ɑ/, high F0, short vocal tract', settings({ f1RefHz: 721, f2RefHz: 1140, f0Hz: 240, tractLengthCm: 15 })],
  ])('has each harmonic at the level in the snapshot: %s', (_, s) => {
    const samples = render(playing(s), 1);
    for (const h of snapshot(s).harmonics.filter((h) => h.hz < 5000)) {
      expect(levelAt(samples, h.hz, s.f0Hz) - OUTPUT_GAIN_DB).toBeCloseTo(h.outputDb, 1);
    }
  });

  it('has energy only at whole-number multiples of F0', () => {
    const f0 = 187.5; // exactly on an analysis bin
    const { db, binHz } = spectrum(render(playing(settings({ f0Hz: f0 })), 1.4));
    const strongest = Math.max(...db);
    for (let k = 0; k < db.length; k++) {
      const hz = k * binHz;
      const distance = Math.abs(hz - Math.max(1, Math.round(hz / f0)) * f0);
      if (distance > 5 * binHz) expect(db[k]).toBeLessThan(strongest - 80);
    }
  });

  it.each([[48_000, 2], [44_100, 2], [96_000, 4], [16_000, 1]])(
    'keeps the same spectrum in the samples sent to the spectrogram at %s Hz', (sampleRate, decimation) => {
      expect(analysisDecimation(sampleRate)).toBe(decimation);
      const f0 = 200;
      const s = settings({ f0Hz: f0, tiltDbPerOctave: 0, intensityDb: -40 });
      const samples = render(playing(s, sampleRate), 1.5, sampleRate);
      const sent = samples.filter((_v, i) => i % decimation === 0);
      const { db, binHz } = spectrum(sent, sampleRate / decimation);
      const strongest = Math.max(...db);
      for (let k = 0; k < db.length; k++) {
        const n = Math.max(1, Math.round((k * binHz) / f0));
        if (Math.abs(k * binHz - n * f0) > 5 * binHz) expect(db[k]).toBeLessThan(strongest - 80);
      }
    });

  it('is silent until it is told to play, and silent again after it is told to stop', () => {
    const synth = new VowelSynthesizer(SAMPLE_RATE, settings());
    expect(render(synth, 0.1).every((v) => v === 0)).toBe(true);
    synth.setPlaying(true);
    expect(render(synth, 0.2).some((v) => Math.abs(v) > 0.01)).toBe(true);
    synth.setPlaying(false);
    render(synth, 0.1);
    expect(synth.silent).toBe(true);
    expect(render(synth, 0.1).every((v) => v === 0)).toBe(true);
  });

  it('stops its harmonics below half of a low sample rate', () => {
    const s = settings({ f0Hz: 200 });
    const { db, binHz } = spectrum(render(playing(s, 16_000), 1, 16_000), 16_000);
    const strongest = Math.max(...db);
    expect(strongest).toBeGreaterThan(-60);
    // 45% of the sample rate is 7200 Hz.
    expect(Math.max(...db.filter((_level, k) => k * binHz > 7300))).toBeLessThan(strongest - 80);
  });

  it.each<[string, Partial<SynthSettings>, Partial<SynthSettings>]>([
    ['F0', { f0Hz: 60 }, { f0Hz: 500 }],
    ['F0, downward', { f0Hz: 500 }, { f0Hz: 60 }],
    ['intensity', { intensityDb: -40 }, { intensityDb: -5 }],
    ['spectral tilt', { tiltDbPerOctave: 18 }, { tiltDbPerOctave: 5 }],
    ['vocal tract length', { tractLengthCm: 10 }, { tractLengthCm: 20 }],
    ['vowel', { f1RefHz: 282, f2RefHz: 2296 }, { f1RefHz: 721, f2RefHz: 1140 }],
  ])('does not click when a setting jumps: %s', (_, before, after) => {
    // Harmonics stop at 10 kHz, so any energy well above that comes from a discontinuity.
    // The change starts just before the middle of the analysis window.
    const synth = playing(settings(before));
    const samples = new Float32Array(4096);
    synth.render(samples.subarray(0, 1536));
    synth.update(settings(after));
    synth.render(samples.subarray(1536));
    const { db, binHz } = spectrum(samples);
    const strongest = Math.max(...db);
    const above = db.filter((_level, k) => k * binHz > 12_000);
    expect(Math.max(...above)).toBeLessThan(strongest - 70);
  });

  it('never exceeds full scale, even when every setting is at an extreme', () => {
    const ids = Object.keys(SETTING_RANGES) as SettingId[];
    const corners: SynthSettings[] = [];
    for (let bits = 0; bits < 2 ** ids.length; bits++) {
      let s = DEFAULT_SETTINGS;
      ids.forEach((id, i) => { s = withSetting(s, id, SETTING_RANGES[id][(bits >> i) & 1 ? 'max' : 'min']); });
      corners.push(s);
    }
    const synth = playing(corners[0]);
    let peak = 0;
    // Visit the corners out of order, so that most settings jump at once.
    for (let i = 0; i < corners.length; i++) {
      synth.update(corners[(i * 37) % corners.length]);
      for (const v of render(synth, 0.15)) peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeLessThan(1);
    expect(peak).toBeGreaterThan(0.9); // the extremes do reach the limiter
  });

  it('does not use the limiter for any reference vowel at the default intensity and tilt', () => {
    for (const v of REFERENCE_VOWELS) {
      expect(playing(settings({ f1RefHz: v.f1Hz, f2RefHz: v.f2Hz })).limiterDb).toBeCloseTo(0);
    }
  });

  it('keeps relative levels when the limiter lowers the output', () => {
    const s = settings({ intensityDb: 0, tiltDbPerOctave: 0 });
    const synth = playing(s);
    const samples = render(synth, 1);
    expect(synth.limiterDb).toBeLessThan(-10);
    for (const h of snapshot(s).harmonics.filter((h) => h.hz < 5000)) {
      expect(levelAt(samples, h.hz, s.f0Hz) - OUTPUT_GAIN_DB - synth.limiterDb).toBeCloseTo(h.outputDb, 1);
    }
  });
});

describe('the source', () => {
  it('places harmonics at whole-number multiples of F0', () => {
    const { harmonics } = snapshot(settings({ f0Hz: 150 }));
    expect(harmonics.slice(0, 4).map((h) => h.hz)).toEqual([150, 300, 450, 600]);
    expect(harmonics.slice(0, 4).map((h) => h.number)).toEqual([1, 2, 3, 4]);
  });

  it('changes F0 without changing the filter function', () => {
    const low = snapshot(settings({ f0Hz: 100 }));
    const high = snapshot(settings({ f0Hz: 300 }));
    expect(high.harmonics[0].hz).toBe(300);
    expect(high.filterFunction).toEqual(low.filterFunction);
  });

  it('changes the level of each harmonic by the change in tilt times its octaves above F0', () => {
    const a = snapshot(settings({ tiltDbPerOctave: 8 })).harmonics;
    const b = snapshot(settings({ tiltDbPerOctave: 9 })).harmonics;
    expect(b[0].sourceDb - a[0].sourceDb).toBeCloseTo(0);
    expect(b[1].sourceDb - a[1].sourceDb).toBeCloseTo(-1);
    expect(b[3].sourceDb - a[3].sourceDb).toBeCloseTo(-2);
  });

  it('moves every harmonic by the same number of dB when intensity changes', () => {
    const a = snapshot(settings({ intensityDb: -20 }));
    const b = snapshot(settings({ intensityDb: -13 }));
    a.harmonics.forEach((h, i) => {
      expect(b.harmonics[i].sourceDb - h.sourceDb).toBeCloseTo(7);
      expect(b.harmonics[i].outputDb - h.outputDb).toBeCloseTo(7);
    });
    expect(b.filterFunction).toEqual(a.filterFunction);
  });
});

describe('the filter', () => {
  it.each([
    [17.5, [480, 1440, 2400]],
    [15, [560, 1680, 2800]],
  ])('follows the quarter-wavelength rule for a uniform tube of %s cm', (tractLengthCm, expected) => {
    const s = snapshot(settings({ tractLengthCm }));
    s.formants.forEach((f, i) => expect(f).toBeCloseTo(expected[i], 6));
    const found = peaks(s);
    expected.forEach((hz, i) => expect(Math.abs(found[i].hz - hz)).toBeLessThanOrEqual(10));
    const levels = found.map((p) => p.gainDb);
    expect(Math.max(...levels) - Math.min(...levels)).toBeLessThan(0.5);
  });

  it('scales every formant by the same factor, and keeps the vowel, when only the length changes', () => {
    for (const v of REFERENCE_VOWELS) {
      const base = settings({ f1RefHz: v.f1Hz, f2RefHz: v.f2Hz });
      const long = snapshot(base);
      const short = snapshot({ ...base, tractLengthCm: 12.5 });
      short.formants.forEach((f, i) => expect(f / long.formants[i]).toBeCloseTo(17.5 / 12.5, 9));
      expect(short.closestVowels).toEqual(long.closestVowels);
    }
  });

  it('moves F1 and F2 separately', () => {
    const base = snapshot(UNIFORM_TUBE).formants;
    const f1 = snapshot(settings({ f1RefHz: 700 })).formants;
    const f2 = snapshot(settings({ f2RefHz: 1100 })).formants;
    expect([f1[0], f1[1]]).toEqual([700, base[1]]);
    expect([f2[0], f2[1]]).toEqual([base[0], 1100]);
  });

  it('keeps F3 at least 600 Hz above F2 at the reference length', () => {
    expect(snapshot(settings({ f1RefHz: 282, f2RefHz: 2296 })).formants[2]).toBeCloseTo(2896);
  });

  it('has a peak at each formant of /ɑ/', () => {
    const s = snapshot(settings({ f1RefHz: 720, f2RefHz: 1140 }));
    for (const hz of [720, 1140, 2400]) expect(peaks(s).some((p) => Math.abs(p.hz - hz) <= 20)).toBe(true);
    expect(gainAt(s, 720)).toBeGreaterThan(gainAt(s, 930));
  });
});

describe('the closest vowel', () => {
  it.each([10, 17.5, 20])('names every reference vowel as itself at %s cm', (tractLengthCm) => {
    for (const v of REFERENCE_VOWELS) {
      const s = snapshot(settings({ f1RefHz: v.f1Hz, f2RefHz: v.f2Hz, tractLengthCm }));
      expect(s.closestVowels.map((c) => c.ipa)).toEqual([v.ipa]);
    }
  });

  it('names both vowels midway between two neighbors', () => {
    const named = (f1RefHz: number, f2RefHz: number) =>
      snapshot(settings({ f1RefHz, f2RefHz })).closestVowels.map((v) => v.ipa).sort();
    expect(named((419 + 403) / 2, (1900 + 2092) / 2)).toEqual(['e', 'ɪ'].sort());
    expect(named((591 + 707) / 2, (1728 + 1696) / 2)).toEqual(['æ', 'ɛ'].sort());
  });
});

describe('changing a setting', () => {
  it('stops at the end of the range', () => {
    expect(withSetting(DEFAULT_SETTINGS, 'f0Hz', 900).f0Hz).toBe(500);
    expect(withSetting(DEFAULT_SETTINGS, 'tractLengthCm', 1).tractLengthCm).toBe(10);
  });

  it('stops F1 and F2 before they meet, and does not push the other one', () => {
    const f1 = withSetting(settings({ f2RefHz: 900 }), 'f1RefHz', 1000);
    expect([f1.f1RefHz, f1.f2RefHz]).toEqual([750, 900]);
    const f2 = withSetting(settings({ f1RefHz: 800 }), 'f2RefHz', 500);
    expect([f2.f1RefHz, f2.f2RefHz]).toEqual([800, 950]);
    expect(allowedRange(f2, 'f2RefHz')).toEqual({ min: 950, max: 2600 });
  });

  it('ignores a value that is not a number', () => {
    expect(withSetting(DEFAULT_SETTINGS, 'f0Hz', NaN)).toBe(DEFAULT_SETTINGS);
  });
});
