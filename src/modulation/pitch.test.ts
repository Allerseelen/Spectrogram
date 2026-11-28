import { describe, expect, it } from 'vitest';
import { trackPitch } from './pitch';
import { concat, median, sawtooth, syntheticVowel } from './testSignals';

const FS = 48000;

/** Median F0 of the voiced frames between `fromS` and `toS`. */
function medianF0(pitch: ReturnType<typeof trackPitch>, fromS: number, toS: number): number {
  const values: number[] = [];
  for (let i = 0; i < pitch.times.length; i++) {
    if (pitch.times[i] >= fromS && pitch.times[i] <= toS && pitch.f0[i] > 0) values.push(pitch.f0[i]);
  }
  return median(values);
}

/** `actual` within `relTol` (e.g. 0.01 = 1%) of `expected`. */
function expectWithin(actual: number, expected: number, relTol: number): void {
  expect(Math.abs(actual - expected) / expected, `${actual} vs ${expected}`).toBeLessThanOrEqual(relTol);
}

describe('trackPitch', () => {
  it('measures the F0 of a synthetic vowel', () => {
    const pitch = trackPitch(syntheticVowel({ sampleRate: FS, durationS: 1, f0: 200 }), FS);
    expectWithin(medianF0(pitch, 0.2, 0.8), 200, 0.01);
  });

  it('reads the fundamental, not an octave below, on a harmonic-rich sawtooth', () => {
    for (const f0 of [90, 140, 310, 520]) {
      const pitch = trackPitch(sawtooth(44100, 0.6, f0), 44100);
      expectWithin(medianF0(pitch, 0.1, 0.5), f0, 0.01);
    }
  });

  it('marks silence as unvoiced and finds where the voice stops', () => {
    const signal = concat(syntheticVowel({ sampleRate: FS, durationS: 0.5, f0: 180 }), new Float32Array(FS / 2));
    const pitch = trackPitch(signal, FS);
    for (let i = 0; i < pitch.times.length; i++) {
      const t = pitch.times[i];
      if (t < 0.45) expect(pitch.f0[i], `frame at ${t}`).toBeGreaterThan(0);
      if (t > 0.55) expect(pitch.f0[i], `frame at ${t}`).toBe(0);
    }
  });

  it('follows a gliding F0', () => {
    const glide = (t: number) => 120 + 160 * t; // 120 -> 280 Hz over 1 s
    const pitch = trackPitch(syntheticVowel({ sampleRate: FS, durationS: 1, f0: glide }), FS);
    for (let i = 0; i < pitch.times.length; i++) {
      const t = pitch.times[i];
      if (t > 0.1 && t < 0.9) expectWithin(pitch.f0[i], glide(t), 0.03);
    }
  });

  it('spaces frames by 0.75 / floor and returns none for a signal shorter than one window', () => {
    const pitch = trackPitch(syntheticVowel({ sampleRate: FS, durationS: 1, f0: 200 }), FS);
    expect(pitch.timeStep).toBeCloseTo(0.01);
    expect(pitch.times[1] - pitch.times[0]).toBeCloseTo(0.01);
    expect(trackPitch(new Float32Array(100), FS).f0.length).toBe(0);
  });
});
