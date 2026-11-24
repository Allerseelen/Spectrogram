import type { AnalysisSettings } from './analysisSettings';
import { nextPowerOfTwo } from './fft';

/**
 * How a Recording is cut into analysis frames for a given sample rate and
 * FFT Window Length. Pure function of its inputs: every module that needs to
 * map frames to time or bins to Hz derives it from here.
 */
export interface FrameGeometry {
  readonly sampleRate: number;
  /** Samples in the physical Gaussian window (2x the effective FFT Window Length). */
  readonly windowSamples: number;
  readonly fftSize: number;
  /** fftSize / 2 + 1 bins, from 0 Hz to Nyquist. */
  readonly binCount: number;
  /** Hz between adjacent bins. */
  readonly binHz: number;
  /** Samples between frame centres. */
  readonly hopSamples: number;
  /** Seconds between frame centres. Frame i is centred at t = i * timeStep. */
  readonly timeStep: number;
}

/** Shortest time step; finer than this is invisible at any useful zoom. */
const MIN_TIME_STEP_S = 0.001;

export function frameGeometry(sampleRate: number, settings: AnalysisSettings): FrameGeometry {
  const effectiveS = settings.windowLengthMs / 1000;
  const windowSamples = Math.max(2, Math.round(2 * effectiveS * sampleRate));
  const fftSize = nextPowerOfTwo(windowSamples);
  // Time step chosen automatically (SPEC §5): Praat's oversampling limit,
  // L / (8 * sqrt(pi)), but never below 1 ms. Wideband 1 ms, Narrowband 2.82 ms.
  const step = Math.max(effectiveS / (8 * Math.sqrt(Math.PI)), MIN_TIME_STEP_S);
  const hopSamples = Math.max(1, Math.round(step * sampleRate));
  return {
    sampleRate,
    windowSamples,
    fftSize,
    binCount: fftSize / 2 + 1,
    binHz: sampleRate / fftSize,
    hopSamples,
    timeStep: hopSamples / sampleRate,
  };
}

/** Number of frames whose centre lies inside a signal of `sampleCount` samples. */
export function frameCountFor(geometry: FrameGeometry, sampleCount: number): number {
  return Math.ceil(sampleCount / geometry.hopSamples);
}
