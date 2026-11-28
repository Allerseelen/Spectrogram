import { describe, expect, it } from 'vitest';
import { computeSpectrogram, type Spectrogram } from './spectrogram';
import { WIDEBAND, NARROWBAND } from './analysisSettings';

function tone(freqHz: number, seconds: number, sampleRate: number, amplitude = 0.5): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  for (let n = 0; n < out.length; n++) out[n] = amplitude * Math.sin((2 * Math.PI * freqHz * n) / sampleRate);
  return out;
}

function peakFrequency(spec: Spectrogram, frame: number): number {
  const column = spec.frame(frame);
  let best = 0;
  for (let k = 1; k < column.length; k++) if (column[k] > column[best]) best = k;
  return best * spec.binHz;
}

describe('computeSpectrogram', () => {
  it.each([44100, 48000])('puts a 1 kHz pure tone peak at 1 kHz (Wideband, %i Hz)', (sampleRate) => {
    const spec = computeSpectrogram(tone(1000, 0.5, sampleRate), sampleRate, WIDEBAND);
    const middle = Math.floor(spec.frameCount / 2);
    expect(Math.abs(peakFrequency(spec, middle) - 1000)).toBeLessThanOrEqual(spec.binHz);
  });

  it('resolves a pure tone more finely with Narrowband', () => {
    const spec = computeSpectrogram(tone(1234, 0.5, 48000), 48000, NARROWBAND);
    expect(spec.binHz).toBeLessThan(15);
    expect(Math.abs(peakFrequency(spec, Math.floor(spec.frameCount / 2)) - 1234)).toBeLessThanOrEqual(spec.binHz);
  });

  it('reports a 1 kHz sine of amplitude 0.5 at about -6 dB', () => {
    const spec = computeSpectrogram(tone(1000, 0.5, 48000, 0.5), 48000, NARROWBAND);
    expect(spec.peakDb).toBeGreaterThan(-6.5);
    expect(spec.peakDb).toBeLessThan(-5.5);
  });

  it('applies pre-emphasis: 6 dB per octave, so 4 kHz reads 18 dB above an equal 500 Hz tone', () => {
    const sr = 48000;
    const low = computeSpectrogram(tone(500, 0.5, sr, 0.1), sr, NARROWBAND);
    const high = computeSpectrogram(tone(4000, 0.5, sr, 0.1), sr, NARROWBAND);
    expect(high.peakDb - low.peakDb).toBeCloseTo(18, 0);
  });

  it('spans the signal: one frame per time step', () => {
    const spec = computeSpectrogram(tone(1000, 1, 48000), 48000, WIDEBAND);
    expect(spec.timeStep).toBeCloseTo(0.001, 6);
    expect(spec.duration).toBeCloseTo(1, 3);
  });

  describe('two close tones (1000 Hz and 1100 Hz)', () => {
    const sr = 48000;
    const signal = new Float32Array(sr);
    const a = tone(1000, 1, sr, 0.3);
    const b = tone(1100, 1, sr, 0.3);
    for (let n = 0; n < signal.length; n++) signal[n] = a[n] + b[n];

    /** Mean level (dB) over the middle half of the frames, at `hz` (linear interpolation between bins). */
    function meanLevelAt(spec: Spectrogram, hz: number): number {
      const k = hz / spec.binHz;
      const k0 = Math.floor(k);
      const frac = k - k0;
      const first = Math.floor(spec.frameCount / 4);
      const last = Math.floor((3 * spec.frameCount) / 4);
      let sum = 0;
      for (let f = first; f < last; f++) {
        const col = spec.frame(f);
        sum += col[k0] * (1 - frac) + col[k0 + 1] * frac;
      }
      return sum / (last - first);
    }

    /** How far the level sags between the two tones, below the weaker tone (dB). */
    function dipBetweenTones(spec: Spectrogram): number {
      let lowest = Infinity;
      for (let hz = 1000; hz <= 1100; hz += 1) lowest = Math.min(lowest, meanLevelAt(spec, hz));
      return Math.min(meanLevelAt(spec, 1000), meanLevelAt(spec, 1100)) - lowest;
    }

    it('are resolved as two peaks in a Narrowband Spectrogram', () => {
      expect(dipBetweenTones(computeSpectrogram(signal, sr, NARROWBAND))).toBeGreaterThanOrEqual(6);
    });

    it('are blurred into one peak in a Wideband Spectrogram', () => {
      expect(dipBetweenTones(computeSpectrogram(signal, sr, WIDEBAND))).toBeLessThan(1);
    });
  });

  it('chooses the Narrowband time step from the window length (Praat: L / (8 sqrt(pi)) = 2.82 ms)', () => {
    const spec = computeSpectrogram(tone(1000, 1, 48000), 48000, NARROWBAND);
    expect(spec.timeStep).toBeCloseTo(0.00282, 4);
  });
});
