import type { AnalysisSettings } from '../dsp/analysisSettings';
import { frameGeometry } from '../dsp/frameGeometry';
import { Spectrogram } from '../dsp/spectrogram';
import type { AnalysisRequest, AnalysisResponse } from './protocol';

/** A running analysis job; frames land in `spectrogram` as they arrive. */
export interface AnalysisJob {
  readonly spectrogram: Spectrogram;
  /** Send audio (the buffer is transferred: do not reuse it). */
  push(samples: Float32Array): void;
  /** Flush remaining frames; resolves once the final frames have arrived. */
  finish(): Promise<Spectrogram>;
  cancel(): void;
}

/**
 * Main-thread handle on the analysis worker. All FFT work happens in the
 * worker; this side only appends returned frames to a Spectrogram and
 * notifies `onFrames` so the view can redraw.
 */
export class AnalysisClient {
  private readonly worker: Worker;
  private nextJobId = 1;
  private readonly listeners = new Map<number, (r: AnalysisResponse) => void>();

  constructor() {
    this.worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<AnalysisResponse>) => this.listeners.get(e.data.jobId)?.(e.data);
  }

  start(sampleRate: number, settings: AnalysisSettings, onFrames: (spec: Spectrogram) => void = () => {}): AnalysisJob {
    const jobId = this.nextJobId++;
    const spectrogram = new Spectrogram(frameGeometry(sampleRate, settings));
    let resolveFinal!: (s: Spectrogram) => void;
    let rejectFinal!: (e: Error) => void;
    const done = new Promise<Spectrogram>((res, rej) => { resolveFinal = res; rejectFinal = rej; });

    this.listeners.set(jobId, (r) => {
      if (r.type === 'error') {
        this.listeners.delete(jobId);
        rejectFinal(new Error(r.message));
        return;
      }
      spectrogram.append(r.frames);
      onFrames(spectrogram);
      if (r.final) {
        this.listeners.delete(jobId);
        resolveFinal(spectrogram);
      }
    });
    this.send({ type: 'start', jobId, sampleRate, settings });

    return {
      spectrogram,
      push: (samples) => this.send({ type: 'samples', jobId, samples }, [samples.buffer as ArrayBuffer]),
      finish: () => { this.send({ type: 'finish', jobId }); return done; },
      cancel: () => { this.listeners.delete(jobId); this.send({ type: 'cancel', jobId }); },
    };
  }

  private send(msg: AnalysisRequest, transfer: Transferable[] = []): void {
    this.worker.postMessage(msg, transfer);
  }
}
