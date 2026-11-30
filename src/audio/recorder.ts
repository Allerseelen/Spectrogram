import type { AnalysisSettings } from '../dsp/analysisSettings';
import type { Spectrogram } from '../dsp/spectrogram';
import type { AnalysisClient } from '../worker/analysisClient';
import { openMicrophone } from './microphone';
import type { Recording } from './recording';
import { RecordingBuffer } from './recordingBuffer';

/** Re-exported for the many modules that import it from here. */
export type { Recording } from './recording';

export interface RecordingResult {
  readonly recording: Recording;
  readonly spectrogram: Spectrogram;
  /** True when recording stopped by itself at the safety limit (MAX_RECORDING_S), not by Stop. */
  readonly reachedLimit: boolean;
}

export interface ActiveRecording {
  readonly sampleRate: number;
  /** Spectrogram growing as audio arrives; redraw it from `onFrames`. */
  readonly spectrogram: Spectrogram;
  /** Stop early. Safe to call more than once. */
  stop(): void;
  /** Resolves when recording has stopped (Stop pressed or the safety limit reached) and analysis is complete. */
  readonly done: Promise<RecordingResult>;
}

/**
 * Record from the microphone until `stop` (or the safety limit,
 * MAX_RECORDING_S), analyzing live in the worker. `onFrames` fires
 * whenever new Spectrogram frames arrive.
 */
export async function startRecording(options: {
  analysis: AnalysisSettings;
  client: AnalysisClient;
  onFrames: (spec: Spectrogram) => void;
  /** Every captured chunk as it arrives, e.g. for the input level meter. */
  onInput?: (samples: Float32Array) => void;
}): Promise<ActiveRecording> {
  let buffer: RecordingBuffer | null = null;
  let job: ReturnType<AnalysisClient['start']> | null = null;
  let stopped = false;
  let resolveStopped!: () => void;
  const stoppedSignal = new Promise<void>((res) => { resolveStopped = res; });

  const stop = () => {
    if (stopped) return;
    stopped = true;
    resolveStopped();
  };

  const mic = await openMicrophone((chunk) => {
    if (stopped || !buffer || !job) return;
    options.onInput?.(chunk);
    const accepted = buffer.append(chunk);
    if (accepted.length > 0) job.push(accepted.slice());
    if (buffer.isFull) stop();
  });
  buffer = new RecordingBuffer(mic.sampleRate);
  job = options.client.start(mic.sampleRate, options.analysis, options.onFrames);

  const activeJob = job;
  const activeBuffer = buffer;
  const done = stoppedSignal.then(async () => {
    await mic.close();
    const spectrogram = await activeJob.finish();
    const recording = { sampleRate: mic.sampleRate, samples: activeBuffer.samples() };
    return { recording, spectrogram, reachedLimit: activeBuffer.isFull };
  });

  return { sampleRate: mic.sampleRate, spectrogram: activeJob.spectrogram, stop, done };
}
