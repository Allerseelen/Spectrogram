import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import { analyseSource, modulate } from '../modulation/modulate';
import { syntheticVowel } from '../modulation/testSignals';
import { ModulationClient, type ModulationPort } from './modulationClient';
import { createModulationHost } from './modulationHost';
import type { ModulationRequest, ModulationResponse } from './modulationProtocol';

/** A port that runs the real host asynchronously, like a worker, and logs requests. */
function hostPort(): ModulationPort & { readonly requests: ModulationRequest['type'][] } {
  const requests: ModulationRequest['type'][] = [];
  const port = {
    requests,
    onmessage: null as ((e: MessageEvent<ModulationResponse>) => void) | null,
    postMessage(msg: ModulationRequest) {
      requests.push(msg.type);
      setTimeout(() => host.handle(msg), 0);
    },
  };
  const host = createModulationHost((r) => port.onmessage?.({ data: r } as MessageEvent<ModulationResponse>));
  return port;
}

const FS = 16000;
const RECORDING: Recording = { sampleRate: FS, samples: syntheticVowel({ sampleRate: FS, durationS: 0.4, f0: 150 }) };

describe('ModulationClient', () => {
  it('returns the modulated Recording at the source sample rate, leaving the source as it was', async () => {
    const copy = RECORDING.samples.slice();
    const client = new ModulationClient(hostPort());
    const result = await client.modulate(RECORDING, { f0ShiftCents: 1200 });
    expect(result.sampleRate).toBe(FS);
    expect(result.samples).toEqual(modulate(copy, FS, { f0ShiftCents: 1200 }));
    expect(RECORDING.samples).toEqual(copy);
  });

  it('analyses each Recording once, however often it is modulated', async () => {
    const port = hostPort();
    const client = new ModulationClient(port);
    await Promise.all([client.modulate(RECORDING, { f0ShiftCents: 100 }), client.modulate(RECORDING, { f0ShiftCents: -100 })]);
    await client.modulate(RECORDING, { f0ShiftCents: 300 });
    expect(port.requests.filter((t) => t === 'analyse')).toHaveLength(1);
    expect(await client.analyse(RECORDING)).toEqual(analyseSource(RECORDING.samples, FS));
  });

  it("analyses a Derived Track's Recording around its F0 Shift", async () => {
    const client = new ModulationClient(hostPort());
    const derived: Recording = { sampleRate: FS, samples: RECORDING.samples.slice() };
    expect(await client.analyse(derived, 2400)).toEqual(analyseSource(derived.samples, FS, 2400));
  });

  it('rejects when the worker reports an error', async () => {
    const client = new ModulationClient(hostPort());
    await expect(client.modulate(RECORDING, { f0ShiftCents: Number.NaN })).rejects.toThrow();
  });
});
