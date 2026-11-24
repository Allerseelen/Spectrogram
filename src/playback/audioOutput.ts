import type { Recording } from '../audio/recorder';

/** One sound started by an AudioOutput. */
export interface PlayingSound {
  /** When the first sample is heard, on the output's clock (start time plus output latency). */
  readonly startedAt: number;
  /** Stop now. Does not call `onEnded`. Safe to call more than once. */
  stop(): void;
}

/**
 * Where Track audio is sent. The Web Audio implementation lives in
 * `webAudioOutput.ts`; tests use a fake with a hand-driven clock.
 */
export interface AudioOutput {
  /** The output clock, in seconds. */
  now(): number;
  /**
   * Play `durationS` seconds of `recording` starting `offsetS` seconds in.
   * `onEnded` fires once, only when the sound reaches its end on its own.
   */
  start(recording: Recording, offsetS: number, durationS: number, onEnded: () => void): PlayingSound;
}
