/** The audio of one Recording: mono samples at their native rate. (Names live on the Track.) */
export interface Recording {
  readonly sampleRate: number;
  readonly samples: Float32Array;
}

/** A Recording's length in seconds. */
export function durationS(recording: Recording): number {
  return recording.samples.length / recording.sampleRate;
}
