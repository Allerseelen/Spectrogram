import type { AnalysisSettings } from './analysisSettings';
import { frameGeometry, type FrameGeometry } from './frameGeometry';
import { SpectrogramAnalyzer } from './spectrogramAnalyzer';

/**
 * The time-frequency image of a Recording: `frameCount` columns of
 * `binCount` levels in dB. Levels are relative to a full-scale sine
 * (amplitude 1 -> 0 dB) and already include pre-emphasis.
 *
 * Frames can be appended as they arrive from the analysis worker, so the
 * same object backs both the live view and the finished Track.
 */
export class Spectrogram {
  readonly geometry: FrameGeometry;
  private levels: Float32Array;
  private count = 0;
  private peak = -Infinity;

  constructor(geometry: FrameGeometry, initialFrameCapacity = 256) {
    this.geometry = geometry;
    this.levels = new Float32Array(Math.max(1, initialFrameCapacity) * geometry.binCount);
  }

  get frameCount(): number { return this.count; }
  get binCount(): number { return this.geometry.binCount; }
  get binHz(): number { return this.geometry.binHz; }
  get timeStep(): number { return this.geometry.timeStep; }
  /** Highest level in any frame so far (dB); -Infinity when empty. */
  get peakDb(): number { return this.peak; }
  /** Time span covered by the frames, in seconds. */
  get duration(): number { return this.count * this.geometry.timeStep; }

  /** Levels of frame `i` (a view, do not mutate). */
  frame(i: number): Float32Array {
    const b = this.geometry.binCount;
    return this.levels.subarray(i * b, (i + 1) * b);
  }

  /** Append whole frames, given as a flat array of `n * binCount` levels. */
  append(frames: Float32Array): void {
    const b = this.geometry.binCount;
    if (frames.length % b !== 0) throw new Error('append: length is not a whole number of frames');
    const needed = (this.count + frames.length / b) * b;
    if (needed > this.levels.length) {
      const grown = new Float32Array(Math.max(needed, this.levels.length * 2));
      grown.set(this.levels.subarray(0, this.count * b));
      this.levels = grown;
    }
    this.levels.set(frames, this.count * b);
    this.count += frames.length / b;
    for (let i = 0; i < frames.length; i++) if (frames[i] > this.peak) this.peak = frames[i];
  }
}

/** Analyse a whole signal at once. */
export function computeSpectrogram(samples: Float32Array, sampleRate: number, settings: AnalysisSettings): Spectrogram {
  const analyzer = new SpectrogramAnalyzer(sampleRate, settings);
  const spec = new Spectrogram(frameGeometry(sampleRate, settings));
  spec.append(analyzer.push(samples));
  spec.append(analyzer.finish());
  return spec;
}
