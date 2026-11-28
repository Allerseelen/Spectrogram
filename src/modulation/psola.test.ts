import { describe, expect, it } from 'vitest';
import { analyseSource } from './modulate';
import { trackPitch } from './pitch';
import { psola } from './psola';
import { median, rms, syntheticVowel } from './testSignals';

const FS = 48000;

describe('psola duration factor (for the Formant Dispersion Scale, up to 4x; no 3x cap)', () => {
  it('stretches to durationFactor times the length while keeping F0 where pitchFactor puts it', () => {
    const vowel = syntheticVowel({ sampleRate: FS, durationS: 0.5, f0: 150 });
    const { marks } = analyseSource(vowel, FS);
    for (const [durationFactor, pitchFactor] of [[4, 1], [2.5, 2], [0.5, 0.75]]) {
      const out = psola(vowel, FS, marks, { pitchFactor, durationFactor });
      expect(out.length).toBe(Math.round(vowel.length * durationFactor));
      expect(rms(out, out.length - 0.05 * FS, out.length)).toBeGreaterThan(0.2 * rms(vowel));
      const pitch = trackPitch(out, FS);
      const f0 = median(Array.from(pitch.f0).filter((f, i) => f > 0 && pitch.times[i] > 0.1 && pitch.times[i] < out.length / FS - 0.1));
      expect(Math.abs(f0 - 150 * pitchFactor) / (150 * pitchFactor), `${durationFactor}x: ${f0}`).toBeLessThan(0.01);
    }
  });
});
