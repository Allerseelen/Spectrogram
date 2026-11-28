import { analyseSource, modulate } from '../modulation/modulate';
import type { ModulationRequest, ModulationResponse } from './modulationProtocol';

/**
 * Worker-side request handler, independent of the Worker global so it can
 * be tested directly. `post` sends a response (and transfers its buffers).
 */
export function createModulationHost(post: (response: ModulationResponse) => void) {
  return {
    handle(msg: ModulationRequest): void {
      try {
        switch (msg.type) {
          case 'analyse':
            post({ type: 'analysed', jobId: msg.jobId, analysis: analyseSource(msg.samples, msg.sampleRate, msg.f0ShiftCents) });
            return;
          case 'modulate':
            post({
              type: 'modulated',
              jobId: msg.jobId,
              samples: modulate(msg.samples, msg.sampleRate, msg.params, msg.analysis),
            });
            return;
        }
      } catch (err) {
        post({ type: 'error', jobId: msg.jobId, message: (err as Error).message });
      }
    },
  };
}
