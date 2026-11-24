import { describe, expect, it } from 'vitest';
import { SpectrogramAnalyzer } from './spectrogramAnalyzer';
import { computeSpectrogram } from './spectrogram';
import { WIDEBAND } from './analysisSettings';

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
});
