import { SpectrogramAnalyzer } from '../dsp/spectrogramAnalyzer';
import type { AnalysisRequest, AnalysisResponse } from './protocol';

/**
 * Worker-side job table, independent of the Worker global so it can be
 * tested directly. `post` sends a response (and transfers its buffer).
 */
export function createAnalysisHost(post: (response: AnalysisResponse) => void) {
  const jobs = new Map<number, SpectrogramAnalyzer>();

  function missing(jobId: number) {
    post({ type: 'error', jobId, message: `No analysis job ${jobId}` });
  }

  return {
    handle(msg: AnalysisRequest): void {
      switch (msg.type) {
        case 'start':
          jobs.set(msg.jobId, new SpectrogramAnalyzer(msg.sampleRate, msg.settings));
          return;
        case 'samples': {
          const analyzer = jobs.get(msg.jobId);
          if (!analyzer) return missing(msg.jobId);
          const frames = analyzer.push(msg.samples);
          if (frames.length > 0) post({ type: 'frames', jobId: msg.jobId, frames, final: false });
          return;
        }
        case 'finish': {
          const analyzer = jobs.get(msg.jobId);
          if (!analyzer) return missing(msg.jobId);
          jobs.delete(msg.jobId);
          post({ type: 'frames', jobId: msg.jobId, frames: analyzer.finish(), final: true });
          return;
        }
        case 'cancel':
          jobs.delete(msg.jobId);
          return;
      }
    },
  };
}
