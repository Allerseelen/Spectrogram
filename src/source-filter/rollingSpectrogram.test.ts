import { describe, expect, it } from 'vitest';
import { NARROWBAND, WIDEBAND } from '../dsp/analysisSettings';
import { GRAYSCALE } from '../render/colormap';
import { RollingSpectrogram, type RollingLayout } from './rollingSpectrogram';

const SAMPLE_RATE = 16_000;
const LAYOUT: RollingLayout = { analysis: NARROWBAND, width: 100, height: 50 };

function rolling(layout = LAYOUT) {
  return new RollingSpectrogram(SAMPLE_RATE, layout, {
    spanS: 1,
    frequencyAxis: { scale: 'linear', minHz: 0, maxHz: 5000 },
    colormap: GRAYSCALE, // white is the lowest level, black the highest
    ceilingDb: 0,
    dynamicRangeDb: 60,
  });
}

function tone(hz: number, seconds: number, amplitude = 1): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, i) =>
    amplitude * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE));
}

/** Frequency at the darkest pixel of the column `back` columns before the newest. */
function darkestHz(r: RollingSpectrogram, back = 0): number {
  const x = (((r.head - 1 - back) % r.width) + r.width) % r.width;
  let best = 0;
  for (let y = 1; y < r.height; y++) if (r.data[(y * r.width + x) * 4] < r.data[(best * r.width + x) * 4]) best = y;
  return (1 - (best + 0.5) / r.height) * 5000;
}

function push(r: RollingSpectrogram, samples: Float32Array): void {
  for (let i = 0; i < samples.length; i += 320) r.push(samples.subarray(i, i + 320));
}

describe('RollingSpectrogram', () => {
  it('shows the newest sound at the right and keeps the last second', () => {
    const r = rolling();
    push(r, tone(1000, 3));
    push(r, tone(3000, 0.5));
    expect(Math.abs(darkestHz(r) - 3000)).toBeLessThan(100);
    expect(Math.abs(darkestHz(r, 30) - 3000)).toBeLessThan(100);
    expect(Math.abs(darkestHz(r, 70) - 1000)).toBeLessThan(100);
  });

  it('uses a fixed reference level, so a sound of lower intensity is drawn lighter', () => {
    const darkest = (amplitude: number) => {
      const r = rolling();
      push(r, tone(1050, 1, amplitude));
      const column = Array.from({ length: r.height }, (_, y) => r.data[(y * r.width + 50) * 4]);
      return Math.min(...column);
    };
    expect(darkest(1)).toBeLessThan(15);
    // 20 dB lower is one third of the 60 dB range.
    expect(darkest(0.1) - darkest(1)).toBeGreaterThan(75);
    expect(darkest(0.1) - darkest(1)).toBeLessThan(95);
  });

  it('keeps the picture while paused, and catches up on resume', () => {
    const r = rolling();
    push(r, tone(1000, 1.5));
    r.pause();
    const before = r.data.slice();
    push(r, tone(3000, 1.5));
    expect(r.data).toEqual(before);
    r.resume();
    expect(Math.abs(darkestHz(r) - 3000)).toBeLessThan(100);
    expect(Math.abs(darkestHz(r, 90) - 3000)).toBeLessThan(100);
  });

  it('analyzes the sound on display again when the analysis or size changes, paused or not', () => {
    const r = rolling();
    push(r, tone(1000, 1.5));
    r.pause();
    push(r, tone(3000, 1.5));
    r.setLayout({ analysis: WIDEBAND, width: 200, height: 80 });
    expect(r.data.length).toBe(200 * 80 * 4);
    expect(Math.abs(darkestHz(r, 5) - 1000)).toBeLessThan(150);
    expect(Math.abs(darkestHz(r, 190) - 1000)).toBeLessThan(150);
  });

  it('leaves no gaps when columns are narrower than the time between frames', () => {
    const r = rolling({ analysis: NARROWBAND, width: 1000, height: 20 });
    push(r, tone(1000, 2));
    for (let x = 0; x < r.width; x++) expect(r.data[x * 4 + 3]).toBe(255);
  });

  it('is empty after clear', () => {
    const r = rolling();
    push(r, tone(1000, 1));
    r.clear();
    expect(r.columnCount).toBe(0);
    expect(r.data.every((v) => v === 0)).toBe(true);
  });
});
