import type { SynthSettings } from './settings';

/** Name the vowel synthesizer's AudioWorkletProcessor is registered under. */
export const SYNTH_PROCESSOR_NAME = 'vowel-synthesizer';

export type SynthCommand =
  | { readonly type: 'settings'; readonly settings: SynthSettings }
  | { readonly type: 'playing'; readonly playing: boolean };

export type SynthEvent =
  /** The sound just sent to the speakers, one of every `analysisDecimation` samples. */
  | { readonly type: 'audio'; readonly samples: Float32Array; readonly limiterDb: number }
  /** The sound has faded out after `playing: false`. */
  | { readonly type: 'silent' };
