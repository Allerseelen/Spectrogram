import type { Recording } from '../audio/recorder';
import type { ModulationParams, SourceAnalysis } from '../modulation/modulate';
import type { ModulationRequest, ModulationResponse } from './modulationProtocol';

/** The part of a Worker the client uses (a fake in tests). */
export interface ModulationPort {
  postMessage(message: ModulationRequest, transfer: Transferable[]): void;
  onmessage: ((e: MessageEvent<ModulationResponse>) => void) | null;
}

/**
 * Main-thread handle on the modulation worker: pitch tracking and PSOLA run
 * off the main thread. Each Recording is analysed once (cached), then every
 * modulation of it reuses that analysis.
 */
export class ModulationClient {
  private readonly port: ModulationPort;
  private nextJobId = 1;
  private readonly pending = new Map<number, (r: ModulationResponse) => void>();
  private readonly analyses = new WeakMap<Recording, Promise<SourceAnalysis>>();

  constructor(port?: ModulationPort) {
    this.port = port ?? new Worker(new URL('./modulation.worker.ts', import.meta.url), { type: 'module' });
    this.port.onmessage = (e) => {
      const settle = this.pending.get(e.data.jobId);
      this.pending.delete(e.data.jobId);
      settle?.(e.data);
    };
  }

  /**
   * The Recording's pitch track and pitch marks (also for the F0 contour
   * overlay). `f0ShiftCents` is a Derived Track's F0 Shift: F0 is searched
   * around it. A Recording belongs to one Track, so its first analysis is
   * cached for it whatever shift later calls pass.
   */
  analyse(recording: Recording, f0ShiftCents = 0): Promise<SourceAnalysis> {
    let analysis = this.analyses.get(recording);
    if (!analysis) {
      analysis = this.request(
        (jobId) => ({ type: 'analyse', jobId, sampleRate: recording.sampleRate, samples: recording.samples.slice(), f0ShiftCents }),
        'analysed',
      ).then((r) => r.analysis);
      analysis.catch(() => this.analyses.delete(recording));
      this.analyses.set(recording, analysis);
    }
    return analysis;
  }

  /** The Recording with `params` applied: a new Recording; the source is never changed. */
  async modulate(recording: Recording, params: ModulationParams): Promise<Recording> {
    const analysis = await this.analyse(recording);
    const r = await this.request(
      (jobId) => ({
        type: 'modulate', jobId, sampleRate: recording.sampleRate, samples: recording.samples.slice(), params, analysis,
      }),
      'modulated',
    );
    return { sampleRate: recording.sampleRate, samples: r.samples };
  }

  private request<T extends Exclude<ModulationResponse['type'], 'error'>>(
    build: (jobId: number) => ModulationRequest,
    expected: T,
  ): Promise<Extract<ModulationResponse, { type: T }>> {
    const msg = build(this.nextJobId++);
    return new Promise((resolve, reject) => {
      this.pending.set(msg.jobId, (r) => {
        if (r.type === expected) resolve(r as Extract<ModulationResponse, { type: T }>);
        else reject(new Error(r.type === 'error' ? r.message : `Unexpected ${r.type} response`));
      });
      this.port.postMessage(msg, [msg.samples.buffer as ArrayBuffer]);
    });
  }
}
