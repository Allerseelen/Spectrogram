import type { Spectrogram } from '../dsp/spectrogram';
import { colormapIndex, type Colormap } from './colormap';
import { unitToFrequency, type FrequencyAxis } from './frequencyAxis';

/** Everything that decides how a Spectrogram is turned into pixels. */
export interface SpectrogramView {
  readonly width: number;
  readonly height: number;
  /** Seconds shown across the full width (the Time Span when fully zoomed out). */
  readonly timeSpanS: number;
  /** Time at the left edge; 0 unless zoomed. */
  readonly startS?: number;
  readonly frequencyAxis: FrequencyAxis;
  readonly colormap: Colormap;
  /** Levels this far below the Track's peak map to the bottom of the colormap. */
  readonly dynamicRangeDb: number;
}

/** RGBA pixels, row 0 at the top; same layout as the DOM's ImageData. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export const DYNAMIC_RANGE_DB = 70;

/**
 * Render a Spectrogram into an RGBA image. Time runs left to right from
 * `startS`; columns after the end of the Recording stay transparent, so a
 * Recording in progress draws left to right without scrolling. Levels are
 * normalized to the Spectrogram's own peak (SPEC §5).
 *
 * When a pixel spans several frames, the loudest level of each bin is used,
 * so short events such as glottal pulses are not lost between pixels.
 */
export function renderSpectrogramImage(spec: Spectrogram, view: SpectrogramView): RgbaImage {
  const { width, height, timeSpanS, colormap, dynamicRangeDb } = view;
  const startS = view.startS ?? 0;
  const data = new Uint8ClampedArray(width * height * 4);
  const frames = spec.frameCount;
  if (frames === 0 || width <= 0 || height <= 0) return { width, height, data };

  const { binCount, binHz, timeStep } = spec;
  const floorDb = spec.peakDb - dynamicRangeDb;

  // Fractional FFT bin for the centre of each pixel row (row 0 = top).
  const rowBin = new Float64Array(height);
  for (let y = 0; y < height; y++) {
    const hz = unitToFrequency(view.frequencyAxis, 1 - (y + 0.5) / height);
    rowBin[y] = Math.min(binCount - 1, Math.max(0, hz / binHz));
  }

  const column = new Float32Array(binCount);
  for (let x = 0; x < width; x++) {
    const t0 = startS + (x * timeSpanS) / width;
    const t1 = startS + ((x + 1) * timeSpanS) / width;
    let first = Math.max(0, Math.ceil(t0 / timeStep - 1e-9));
    let end = Math.min(frames, Math.ceil(t1 / timeStep - 1e-9));
    if (first >= frames) continue; // past the end of the Recording: transparent
    if (end <= first) {
      // Zoomed in further than one frame per pixel: use the nearest frame.
      first = Math.min(frames - 1, Math.round((t0 + t1) / 2 / timeStep));
      end = first + 1;
    }
    column.set(spec.frame(first));
    for (let f = first + 1; f < end; f++) {
      const levels = spec.frame(f);
      for (let k = 0; k < binCount; k++) if (levels[k] > column[k]) column[k] = levels[k];
    }
    for (let y = 0; y < height; y++) {
      const b = rowBin[y];
      const k = Math.floor(b);
      const frac = b - k;
      const db = k + 1 < binCount ? column[k] * (1 - frac) + column[k + 1] * frac : column[k];
      const c = colormapIndex((db - floorDb) / dynamicRangeDb) * 3;
      const p = (y * width + x) * 4;
      data[p] = colormap[c];
      data[p + 1] = colormap[c + 1];
      data[p + 2] = colormap[c + 2];
      data[p + 3] = 255;
    }
  }
  return { width, height, data };
}
