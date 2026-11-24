import type { AnalysisSettings } from '../dsp/analysisSettings';

/**
 * Messages between the main thread and the analysis worker.
 *
 * One job analyses one Recording: `start`, any number of `samples`, then
 * `finish`. The same sequence serves live recording (samples as captured)
 * and re-analysis of stored audio (all samples in one message).
 * Float32Array payloads are transferred, not copied.
 */
export type AnalysisRequest =
  | { type: 'start'; jobId: number; sampleRate: number; settings: AnalysisSettings }
  | { type: 'samples'; jobId: number; samples: Float32Array }
  | { type: 'finish'; jobId: number }
  | { type: 'cancel'; jobId: number };

export type AnalysisResponse =
  /** Whole frames, flat: `frames.length / binCount` frames, in order. */
  | { type: 'frames'; jobId: number; frames: Float32Array; final: boolean }
  | { type: 'error'; jobId: number; message: string };
