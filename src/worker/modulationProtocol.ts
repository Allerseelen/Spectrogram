import type { ModulationParams, SourceAnalysis } from '../modulation/modulate';

/**
 * Messages between the main thread and the modulation worker. Each request
 * is one job answered by one response with the same `jobId`. Sample
 * buffers are transferred, so the main thread sends a copy of the stored
 * audio. The main thread keeps each Recording's analysis and sends it with
 * every `modulate`, so pitch tracking runs once per Recording.
 */
export type ModulationRequest =
  /** `f0ShiftCents`: a Derived Track's F0 Shift, to search F0 around it (default 0). */
  | { type: 'analyse'; jobId: number; sampleRate: number; samples: Float32Array; f0ShiftCents?: number }
  | {
    type: 'modulate';
    jobId: number;
    sampleRate: number;
    samples: Float32Array;
    params: ModulationParams;
    analysis: SourceAnalysis;
  };

export type ModulationResponse =
  | { type: 'analysed'; jobId: number; analysis: SourceAnalysis }
  | { type: 'modulated'; jobId: number; samples: Float32Array }
  | { type: 'error'; jobId: number; message: string };
