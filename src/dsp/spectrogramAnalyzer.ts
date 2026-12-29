import type { AnalysisSettings } from './analysisSettings';
import { FFT } from './fft';
import { frameCountFor, frameGeometry, type FrameGeometry } from './frameGeometry';
import { preemphasisGainsDb } from './preemphasis';
import { gaussianWindow } from './window';

export interface AnalyzerOptions {
  /** Add 6 dB per octave (the default). Turn it off to show levels as they are in the signal. */
  readonly preemphasis?: boolean;
}

/**
 * Incremental Short-Time Fourier analysis. Feed audio with `push` as it
 * arrives; each call returns the frames that became complete. `finish`
 * returns the remaining frames (zero-padded past the end of the signal).
 *
 * Frame i is centred on sample i * hopSamples. A frame is complete once the
 * whole physical window around its centre has been received.
 *
 * Samples that no later frame needs are dropped, so memory stays bounded
 * however long the audio runs.
 */
export class SpectrogramAnalyzer {
  readonly geometry: FrameGeometry;
  private readonly fft: FFT;
  private readonly window: Float64Array;
  private readonly amplitudeScale: number;
  private readonly preemphasis: Float32Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  /** Samples `signalStart` up to `received`, from index 0. */
  private signal = new Float32Array(1 << 16);
  private signalStart = 0;
  private received = 0;
  private emitted = 0;

  constructor(sampleRate: number, settings: AnalysisSettings, options: AnalyzerOptions = {}) {
    this.geometry = frameGeometry(sampleRate, settings);
    this.fft = new FFT(this.geometry.fftSize);
    this.window = gaussianWindow(this.geometry.windowSamples);
    let sum = 0;
    for (const w of this.window) sum += w;
    // |X| of a sine of amplitude A is A * sum(w) / 2, so this maps A=1 to 0 dB.
    this.amplitudeScale = 2 / sum;
    const { binCount, binHz } = this.geometry;
    this.preemphasis = options.preemphasis === false ? new Float32Array(binCount) : preemphasisGainsDb(binCount, binHz);
    this.re = new Float64Array(this.geometry.fftSize);
    this.im = new Float64Array(this.geometry.fftSize);
  }

  /** Samples there is room for now. */
  get bufferLength(): number {
    return this.signal.length;
  }

  push(samples: Float32Array): Float32Array {
    this.store(samples);
    const { hopSamples, windowSamples } = this.geometry;
    const rightHalf = windowSamples - Math.floor(windowSamples / 2);
    // Frames whose window ends at or before `received`.
    const ready = Math.max(0, Math.floor((this.received - rightHalf) / hopSamples) + 1);
    return this.emitUpTo(Math.min(ready, frameCountFor(this.geometry, this.received)));
  }

  finish(): Float32Array {
    return this.emitUpTo(frameCountFor(this.geometry, this.received));
  }

  private store(samples: Float32Array): void {
    if (this.received - this.signalStart + samples.length > this.signal.length) this.makeRoom(samples.length);
    this.signal.set(samples, this.received - this.signalStart);
    this.received += samples.length;
  }

  /** Drop samples before the next frame's window; grow only if that is not enough. */
  private makeRoom(incoming: number): void {
    const { hopSamples, windowSamples } = this.geometry;
    const nextStart = this.emitted * hopSamples - Math.floor(windowSamples / 2);
    const keepFrom = Math.min(this.received, Math.max(this.signalStart, nextStart));
    const kept = this.signal.subarray(keepFrom - this.signalStart, this.received - this.signalStart);
    const needed = kept.length + incoming;
    if (needed > this.signal.length) {
      const grown = new Float32Array(Math.max(needed, this.signal.length * 2));
      grown.set(kept);
      this.signal = grown;
    } else {
      this.signal.copyWithin(0, keepFrom - this.signalStart, this.received - this.signalStart);
    }
    this.signalStart = keepFrom;
  }

  private emitUpTo(frameEnd: number): Float32Array {
    const { binCount } = this.geometry;
    const n = Math.max(0, frameEnd - this.emitted);
    const out = new Float32Array(n * binCount);
    for (let f = 0; f < n; f++) this.analyzeFrame(this.emitted + f, out.subarray(f * binCount, (f + 1) * binCount));
    this.emitted += n;
    return out;
  }

  private analyzeFrame(index: number, out: Float32Array): void {
    const { hopSamples, windowSamples, fftSize, binCount } = this.geometry;
    const { re, im, window, signal } = this;
    const start = index * hopSamples - Math.floor(windowSamples / 2);
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < windowSamples; i++) {
      const s = start + i;
      if (s >= 0 && s < this.received) re[i] = signal[s - this.signalStart] * window[i];
    }
    this.fft.transform(re, im);
    for (let k = 0; k < binCount && k < fftSize; k++) {
      const amplitude = Math.hypot(re[k], im[k]) * this.amplitudeScale;
      out[k] = 20 * Math.log10(amplitude + 1e-12) + this.preemphasis[k];
    }
  }
}
