import { describe, expect, it } from 'vitest';
import { SpectrogramAnalyzer } from './spectrogramAnalyzer';
import { computeSpectrogram } from './spectrogram';
import { NARROWBAND, WIDEBAND } from './analysisSettings';

function noise(length: number, seed = 1): Float32Array {
  const out = new Float32Array(length);
  let s = seed;
  for (let i = 0; i < length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out[i] = s / 2 ** 32 - 0.5;
  }
  return out;
}

describe('SpectrogramAnalyzer (live analysis)', () => {
  it('produces the same frames from audio arriving in chunks as from the whole signal at once', () => {
    const sr = 44100;
    const signal = noise(sr / 2);
    const whole = computeSpectrogram(signal, sr, WIDEBAND);

    const analyzer = new SpectrogramAnalyzer(sr, WIDEBAND);
    const parts: Float32Array[] = [];
    let pos = 0;
    let chunk = 128;
    while (pos < signal.length) {
      parts.push(analyzer.push(signal.subarray(pos, pos + chunk)));
      pos += chunk;
      chunk = chunk === 128 ? 1000 : 128;
    }
    parts.push(analyzer.finish());

    const streamed = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const p of parts) { streamed.set(p, offset); offset += p.length; }

    expect(streamed.length).toBe(whole.frameCount * whole.binCount);
    for (let f = 0; f < whole.frameCount; f++) {
      expect(Array.from(streamed.subarray(f * whole.binCount, (f + 1) * whole.binCount))).toEqual(Array.from(whole.frame(f)));
    }
  });

  it('emits frames while audio is still arriving, not only at the end', () => {
    const sr = 48000;
    const analyzer = new SpectrogramAnalyzer(sr, WIDEBAND);
    const binCount = analyzer.geometry.binCount;
    const framesAfterOneSecond = analyzer.push(noise(sr)).length / binCount;
    // 1 ms steps: nearly all of the ~1000 frames are complete after 1 s.
    expect(framesAfterOneSecond).toBeGreaterThan(990);
  });

  it.each([['Wideband', WIDEBAND], ['Narrowband', NARROWBAND]])(
    'keeps its buffer the same size for 15 s of audio, with the same frames: %s', (_name, settings) => {
      const sr = 16_000;
      const signal = noise(sr * 15);
      const whole = computeSpectrogram(signal, sr, settings);
      const analyzer = new SpectrogramAnalyzer(sr, settings);
      const { binCount } = analyzer.geometry;
      const initial = analyzer.bufferLength;
      let frame = 0;
      let mismatches = 0;
      const check = (levels: Float32Array) => {
        for (let i = 0; i < levels.length; i += binCount, frame++) {
          const expected = whole.frame(frame);
          for (let k = 0; k < binCount; k++) if (levels[i + k] !== expected[k]) mismatches++;
        }
      };
      for (let pos = 0; pos < signal.length; pos += 320) check(analyzer.push(signal.subarray(pos, pos + 320)));
      check(analyzer.finish());
      expect(frame).toBe(whole.frameCount);
      expect(mismatches).toBe(0);
      expect(analyzer.bufferLength).toBe(initial);
    });

  it('shows equal levels for equal sinusoids when pre-emphasis is off, and +6 dB per octave when it is on', () => {
    const sr = 48_000;
    const signal = Float32Array.from({ length: sr / 2 }, (_, i) =>
      0.25 * (Math.sin((2 * Math.PI * 1000 * i) / sr) + Math.sin((2 * Math.PI * 2000 * i) / sr)));
    const levels = (options?: { preemphasis: boolean }) => {
      const analyzer = new SpectrogramAnalyzer(sr, NARROWBAND, options);
      const { binCount, binHz } = analyzer.geometry;
      const frames = analyzer.push(signal);
      const frame = frames.subarray(50 * binCount, 51 * binCount);
      const near = (hz: number) => Math.max(...frame.subarray(Math.floor(hz / binHz) - 2, Math.ceil(hz / binHz) + 3));
      return [near(1000), near(2000)];
    };
    const off = levels({ preemphasis: false });
    expect(off[0]).toBeCloseTo(20 * Math.log10(0.25), 0);
    expect(off[1] - off[0]).toBeCloseTo(0, 0);
    const on = levels();
    expect(on[1] - on[0]).toBeCloseTo(6, 0);
  });
});
