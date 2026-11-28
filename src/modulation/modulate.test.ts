import { describe, expect, it } from 'vitest';
import { analyseSource, modulate } from './modulate';
import { trackPitch, type PitchTrack } from './pitch';
import { concat, lpcPeaks, median, noise, rms, syntheticVowel } from './testSignals';

const FS = 48000;

function medianF0(pitch: PitchTrack, fromS: number, toS: number): number {
  const values: number[] = [];
  for (let i = 0; i < pitch.times.length; i++) {
    if (pitch.times[i] >= fromS && pitch.times[i] <= toS && pitch.f0[i] > 0) values.push(pitch.f0[i]);
  }
  return median(values);
}

function expectWithin(actual: number, expected: number, relTol: number): void {
  expect(Math.abs(actual - expected) / expected, `${actual} vs ${expected}`).toBeLessThanOrEqual(relTol);
}

describe('modulate: F0 Shift', () => {
  it('a 200 Hz synthetic vowel shifted +1200 cents measures 400 Hz', () => {
    const vowel = syntheticVowel({ sampleRate: FS, durationS: 1, f0: 200 });
    const shifted = modulate(vowel, FS, { f0ShiftCents: 1200 });
    expectWithin(medianF0(trackPitch(shifted, FS), 0.2, 0.8), 400, 0.01);
  });

  it('shifts down an octave and by a fifth', () => {
    const vowel = syntheticVowel({ sampleRate: FS, durationS: 1, f0: 200 });
    const analysis = analyseSource(vowel, FS);
    expectWithin(medianF0(trackPitch(modulate(vowel, FS, { f0ShiftCents: -1200 }, analysis), FS), 0.2, 0.8), 100, 0.01);
    expectWithin(medianF0(trackPitch(modulate(vowel, FS, { f0ShiftCents: 700 }, analysis), FS), 0.2, 0.8), 299.66, 0.01);
  });

  it('preserves the duration and sample count at every shift', () => {
    const vowel = syntheticVowel({ sampleRate: 44100, durationS: 0.7, f0: 160 });
    const analysis = analyseSource(vowel, 44100);
    for (const cents of [-2400, -1200, -300, 0, 450, 1200, 2400]) {
      const shifted = modulate(vowel, 44100, { f0ShiftCents: cents }, analysis);
      expect(shifted.length).toBe(vowel.length);
      expect(shifted.every(Number.isFinite)).toBe(true);
      // Sound throughout: no silent stretch at the end from a short output.
      expect(rms(shifted, shifted.length - 4410, shifted.length)).toBeGreaterThan(0.2 * rms(vowel));
    }
  });

  it('keeps the formants where they were', () => {
    const vowel = syntheticVowel({ sampleRate: FS, durationS: 1, f0: 120 });
    const shifted = modulate(vowel, FS, { f0ShiftCents: 500 }, analyseSource(vowel, FS));
    const excerpt = (x: Float32Array) => x.subarray(0.3 * FS, 0.7 * FS);
    const before = lpcPeaks(excerpt(vowel), FS, 50, 4000);
    const after = lpcPeaks(excerpt(shifted), FS, 50, 4000);
    for (const f of [700, 1220, 2600]) {
      const nearest = (peaks: number[]) => peaks.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a));
      expectWithin(nearest(before), f, 0.05);
      expectWithin(nearest(after), f, 0.08);
    }
  });

  it('leaves the audio essentially unchanged at 0 cents, and the source untouched', () => {
    const vowel = syntheticVowel({ sampleRate: FS, durationS: 0.6, f0: 200 });
    const copy = vowel.slice();
    const same = modulate(vowel, FS, { f0ShiftCents: 0 });
    expect(vowel).toEqual(copy);
    expectWithin(rms(same), rms(vowel), 0.1);
    expectWithin(medianF0(trackPitch(same, FS), 0.1, 0.5), 200, 0.01);
  });

  it('time-maps unvoiced noise and silence without adding a buzz or level', () => {
    const signal = concat(new Float32Array(FS / 4), noise(FS / 2, 0.1));
    const out = modulate(signal, FS, { f0ShiftCents: 1200 });
    expect(rms(out, 0, FS / 4 - 600)).toBe(0);
    expectWithin(rms(out, FS / 4 + 1000, (3 * FS) / 4), rms(signal, FS / 4 + 1000, (3 * FS) / 4), 0.2);
    expect(trackPitch(out, FS).f0.every((f) => f === 0)).toBe(true);
  });
});
