import { describe, expect, it } from 'vitest';
import { computeSpectrogram } from '../dsp/spectrogram';
import { NARROWBAND, WIDEBAND } from '../dsp/analysisSettings';
import { renderSpectrogramImage, type SpectrogramView } from './spectrogramImage';
import { DEFAULT_FREQUENCY_AXIS } from './frequencyAxis';
import { INFERNO, colorAt } from './colormap';

const SR = 16000;

function signal(seconds: number, parts: Array<{ from: number; to: number; hz: number; amp: number }>): Float32Array {
  const out = new Float32Array(Math.round(seconds * SR));
  for (const p of parts) {
    for (let n = Math.round(p.from * SR); n < Math.round(p.to * SR); n++) out[n] += p.amp * Math.sin((2 * Math.PI * p.hz * n) / SR);
  }
  return out;
}

const VIEW: SpectrogramView = {
  width: 200,
  height: 100,
  timeSpanS: 10,
  frequencyAxis: DEFAULT_FREQUENCY_AXIS,
  colormap: INFERNO,
  dynamicRangeDb: 70,
};

function pixel(img: { width: number; data: Uint8ClampedArray }, x: number, y: number): number[] {
  const i = (y * img.width + x) * 4;
  return Array.from(img.data.subarray(i, i + 4));
}

function brightestRow(img: { width: number; height: number; data: Uint8ClampedArray }, x: number): number {
  let best = 0;
  let bestSum = -1;
  for (let y = 0; y < img.height; y++) {
    const [r, g, b] = pixel(img, x, y);
    if (r + g + b > bestSum) { bestSum = r + g + b; best = y; }
  }
  return best;
}

describe('renderSpectrogramImage', () => {
  it('draws a 2 kHz tone as a bright band at the 2 kHz height', () => {
    const spec = computeSpectrogram(signal(2, [{ from: 0, to: 2, hz: 2000, amp: 0.5 }]), SR, WIDEBAND);
    const img = renderSpectrogramImage(spec, VIEW);
    // Linear 20 Hz - 10 kHz, top row is 10 kHz: 2 kHz sits ~80% of the way down.
    const expectedRow = Math.round((1 - (2000 - 20) / (10000 - 20)) * VIEW.height);
    expect(Math.abs(brightestRow(img, 10) - expectedRow)).toBeLessThanOrEqual(2);
  });

  it("leaves rows above the Track's own Nyquist frequency blank instead of repeating the top bin", () => {
    // 16 kHz audio has nothing above 8 kHz; the axis runs to 10 kHz.
    const spec = computeSpectrogram(signal(2, [{ from: 0, to: 2, hz: 7900, amp: 0.5 }]), SR, WIDEBAND);
    const img = renderSpectrogramImage(spec, VIEW);
    const nyquistRow = (1 - (8000 - 20) / (10000 - 20)) * VIEW.height; // ~20
    for (let y = 0; y < Math.floor(nyquistRow) - 1; y++) expect(pixel(img, 10, y)[3], `row ${y}`).toBe(0);
    for (let y = Math.ceil(nyquistRow) + 1; y < VIEW.height; y++) expect(pixel(img, 10, y)[3], `row ${y}`).toBe(255);
  });

  it('draws a tone at its height on a Log axis', () => {
    const spec = computeSpectrogram(signal(2, [{ from: 0, to: 2, hz: 1000, amp: 0.5 }]), SR, WIDEBAND);
    const axis = { scale: 'log', minHz: 20, maxHz: 8000 } as const;
    const img = renderSpectrogramImage(spec, { ...VIEW, frequencyAxis: axis });
    const expectedRow = Math.round((1 - Math.log(1000 / 20) / Math.log(8000 / 20)) * VIEW.height);
    expect(Math.abs(brightestRow(img, 10) - expectedRow)).toBeLessThanOrEqual(2);
  });

  it('never loses a narrow harmonic between pixel rows where one row spans many FFT bins', () => {
    const axis = { scale: 'log', minHz: 20, maxHz: 8000 } as const;
    const sum = (rgb: number[]) => rgb[0] + rgb[1] + rgb[2];
    for (const hz of [3100, 3500, 4300, 5900]) {
      const spec = computeSpectrogram(signal(1, [{ from: 0, to: 1, hz, amp: 0.5 }]), SR, NARROWBAND);
      const img = renderSpectrogramImage(spec, { ...VIEW, height: 20, frequencyAxis: axis });
      const row = brightestRow(img, 10);
      expect(sum(pixel(img, 10, row).slice(0, 3)), `${hz} Hz`).toBeGreaterThanOrEqual(sum(colorAt(INFERNO, 0.95)));
    }
  });

  it('places time on a fixed Time Span from the left edge: a 2 s Recording fills only the first fifth of a 10 s Track', () => {
    const spec = computeSpectrogram(signal(2, [{ from: 0, to: 2, hz: 2000, amp: 0.5 }]), SR, WIDEBAND);
    const img = renderSpectrogramImage(spec, VIEW);
    expect(pixel(img, 30, 50)[3]).toBe(255); // t = 1.5 s: drawn
    expect(pixel(img, 45, 50)[3]).toBe(0); // t = 2.25 s: not yet recorded, transparent
    expect(pixel(img, 150, 50)[3]).toBe(0);
  });

  it('normalizes each Track to its own peak: a quiet Recording looks the same as a loud one', () => {
    const loud = renderSpectrogramImage(computeSpectrogram(signal(1, [{ from: 0, to: 1, hz: 1500, amp: 0.5 }]), SR, WIDEBAND), VIEW);
    const quiet = renderSpectrogramImage(computeSpectrogram(signal(1, [{ from: 0, to: 1, hz: 1500, amp: 0.005 }]), SR, WIDEBAND), VIEW);
    const row = brightestRow(loud, 10);
    expect(pixel(quiet, 10, row)).toEqual(pixel(loud, 10, row));
    // The peak is near the top of the colormap (a pixel row rarely hits the exact peak bin).
    const sum = (rgb: number[]) => rgb[0] + rgb[1] + rgb[2];
    expect(sum(pixel(loud, 10, row).slice(0, 3))).toBeGreaterThanOrEqual(sum(colorAt(INFERNO, 0.95)));
  });

  it('shows 70 dB of dynamic range: anything 70 dB below the peak is the colormap floor', () => {
    const spec = computeSpectrogram(
      signal(2, [
        { from: 0, to: 1, hz: 1500, amp: 0.5 },
        { from: 1, to: 2, hz: 1500, amp: 0.5 * 10 ** (-80 / 20) }, // 80 dB down
      ]),
      SR,
      WIDEBAND,
    );
    const img = renderSpectrogramImage(spec, VIEW);
    const row = brightestRow(img, 10);
    expect(pixel(img, 30, row).slice(0, 3)).toEqual(colorAt(INFERNO, 0)); // t = 1.5 s
  });
});
