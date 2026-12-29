import type { AnalysisSettings } from '../dsp/analysisSettings';
import { SpectrogramAnalyzer } from '../dsp/spectrogramAnalyzer';
import { colormapIndex, type Colormap } from '../render/colormap';
import type { FrequencyAxis } from '../render/frequencyAxis';
import { rowLevels } from '../render/spectrogramImage';

export interface RollingSpectrogramOptions {
  /** Seconds across the full width. */
  readonly spanS: number;
  readonly frequencyAxis: FrequencyAxis;
  readonly colormap: Colormap;
  /** Level (dB re a full-scale sine) at the top of the colormap. Fixed, so that intensity changes show. */
  readonly ceilingDb: number;
  readonly dynamicRangeDb: number;
}

export interface RollingLayout {
  readonly analysis: AnalysisSettings;
  /** Image size in pixels. */
  readonly width: number;
  readonly height: number;
}

/** Audio kept beyond the span, so that the oldest columns can be analyzed again with a full window. */
const EXTRA_HISTORY_S = 0.25;

/**
 * A spectrogram of the most recent `spanS` seconds of audio that never ends.
 * Memory is bounded: a ring of audio and a ring of finished image columns.
 *
 * `data` holds RGBA pixels, row 0 at the top. Its columns are a ring: column
 * `head` is the oldest, and the one before it is the newest. No DOM.
 */
export class RollingSpectrogram {
  private readonly history: Float32Array;
  /** Samples ever received; the newest is at (received - 1) % history.length. */
  private received = 0;
  /** The audio on display while paused, oldest first. */
  private held: Float32Array | null = null;

  private analyzer!: SpectrogramAnalyzer;
  private levelAtRow!: (column: Float32Array, y: number) => number;
  private pixels = new Uint8ClampedArray(0);
  /** Highest level of each bin over the frames of the column being made. */
  private column = new Float32Array(0);
  private columnIndex = -1;
  private frameIndex = 0;

  constructor(
    private readonly sampleRate: number,
    private layout: RollingLayout,
    private readonly options: RollingSpectrogramOptions,
  ) {
    this.history = new Float32Array(Math.ceil((options.spanS + EXTRA_HISTORY_S) * sampleRate));
    this.rebuild();
  }

  get width(): number { return this.layout.width; }
  get height(): number { return this.layout.height; }
  get data(): Uint8ClampedArray { return this.pixels; }
  /** Finished columns since the last rebuild; it only grows between rebuilds. */
  get columnCount(): number { return Math.max(0, this.columnIndex); }
  /** Ring position of the oldest column, which is also where the next one goes. */
  get head(): number { return this.columnCount % this.width; }
  get paused(): boolean { return this.held !== null; }

  /** Add audio. While paused it is kept, and shows after `resume`. */
  push(samples: Float32Array): void {
    const n = this.history.length;
    const kept = samples.length > n ? samples.subarray(samples.length - n) : samples;
    const at = (this.received + samples.length - kept.length) % n;
    const first = Math.min(kept.length, n - at);
    this.history.set(kept.subarray(0, first), at);
    this.history.set(kept.subarray(first), 0);
    this.received += samples.length;
    if (!this.held) this.analyze(samples);
  }

  /** Keep the current picture until `resume`. */
  pause(): void {
    this.held ??= this.recent();
  }

  /** Show the most recent audio again. */
  resume(): void {
    if (!this.held) return;
    this.held = null;
    this.rebuild();
  }

  /** Forget all audio and clear the picture. */
  clear(): void {
    this.received = 0;
    this.held = null;
    this.rebuild();
  }

  /** Change the image size or the analysis; the audio on display is analyzed again. */
  setLayout(layout: RollingLayout): void {
    this.layout = layout;
    this.rebuild();
  }

  /** The audio still kept, oldest first. */
  private recent(): Float32Array {
    const n = this.history.length;
    if (this.received <= n) return this.history.slice(0, this.received);
    const at = this.received % n;
    const out = new Float32Array(n);
    out.set(this.history.subarray(at), 0);
    out.set(this.history.subarray(0, at), n - at);
    return out;
  }

  private rebuild(): void {
    const { width, height, analysis } = this.layout;
    this.analyzer = new SpectrogramAnalyzer(this.sampleRate, analysis, { preemphasis: false });
    this.levelAtRow = rowLevels(this.analyzer.geometry, this.options.frequencyAxis, height);
    this.pixels = new Uint8ClampedArray(width * height * 4);
    this.column = new Float32Array(this.analyzer.geometry.binCount);
    this.columnIndex = -1;
    this.frameIndex = 0;
    this.analyze(this.held ?? this.recent());
  }

  private analyze(samples: Float32Array): void {
    const { binCount, timeStep } = this.analyzer.geometry;
    const frames = this.analyzer.push(samples);
    const columnsPerSecond = this.width / this.options.spanS;
    for (let i = 0; i < frames.length; i += binCount) {
      const levels = frames.subarray(i, i + binCount);
      const index = Math.floor(this.frameIndex++ * timeStep * columnsPerSecond);
      if (index === this.columnIndex) {
        for (let k = 0; k < binCount; k++) if (levels[k] > this.column[k]) this.column[k] = levels[k];
        continue;
      }
      // Columns narrower than the time between frames repeat the last frame.
      for (let x = Math.max(0, this.columnIndex); x < index; x++) this.paint(x % this.width);
      this.columnIndex = index;
      this.column.set(levels);
    }
  }

  private paint(x: number): void {
    const { colormap, ceilingDb, dynamicRangeDb } = this.options;
    const { width, height, pixels } = this;
    for (let y = 0; y < height; y++) {
      const db = this.levelAtRow(this.column, y);
      if (Number.isNaN(db)) continue;
      const c = colormapIndex((db - ceilingDb) / dynamicRangeDb + 1) * 3;
      const p = (y * width + x) * 4;
      pixels[p] = colormap[c];
      pixels[p + 1] = colormap[c + 1];
      pixels[p + 2] = colormap[c + 2];
      pixels[p + 3] = 255;
    }
  }
}
