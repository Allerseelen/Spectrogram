import type { AnalysisSettings } from './analysisSettings';
import { FFT } from './fft';
import { frameCountFor, frameGeometry, type FrameGeometry } from './frameGeometry';
import { preemphasisGainsDb } from './preemphasis';
import { gaussianWindow } from './window';

/**
 * Incremental Short-Time Fourier analysis. Feed audio with `push` as it
 * arrives; each call returns the frames that became complete. `finish`
 * returns the remaining frames (zero-padded past the end of the signal).
 *
 * Frame i is centred on sample i * hopSamples. A frame is complete once the
 * whole physical window around its centre has been received.
 */
export class SpectrogramAnalyzer {
  readonly geometry: FrameGeometry;
  private readonly fft: FFT;
  private readonly window: Float64Array;
  private readonly amplitudeScale: number;
  private readonly preemphasis: Float32Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private signal = new Float32Array(1 << 16);
  private received = 0;
  private emitted = 0;

  constructor(sampleRate: number, settings: AnalysisSettings) {
    this.geometry = frameGeometry(sampleRate, settings);
    this.fft = new FFT(this.geometry.fftSize);
    this.window = gaussianWindow(this.geometry.windowSamples);
    let sum = 0;
    for (const w of this.window) sum += w;
    // |X| of a sine of amplitude A is A * sum(w) / 2, so this maps A=1 to 0 dB.
    this.amplitudeScale = 2 / sum;
    this.preemphasis = preemphasisGainsDb(this.geometry.binCount, this.geometry.binHz);
    this.re = new Float64Array(this.geometry.fftSize);
    this.im = new Float64Array(this.geometry.fftSize);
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
    const needed = this.received + samples.length;
    if (needed > this.signal.length) {
      const grown = new Float32Array(Math.max(needed, this.signal.length * 2));
      grown.set(this.signal.subarray(0, this.received));
      this.signal = grown;
    }
    this.signal.set(samples, this.received);
    this.received = needed;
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
      if (s >= 0 && s < this.received) re[i] = signal[s] * window[i];
    }
    this.fft.transform(re, im);
    for (let k = 0; k < binCount && k < fftSize; k++) {
      const amplitude = Math.hypot(re[k], im[k]) * this.amplitudeScale;
      out[k] = 20 * Math.log10(amplitude + 1e-12) + this.preemphasis[k];
    }
  }
}
