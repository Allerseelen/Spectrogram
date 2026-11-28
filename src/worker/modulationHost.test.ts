import { describe, expect, it } from 'vitest';
import { analyzeSource, modulate } from '../modulation/modulate';
import { syntheticVowel } from '../modulation/testSignals';
import { createModulationHost } from './modulationHost';
import type { ModulationResponse } from './modulationProtocol';

const FS = 16000;
const VOWEL = syntheticVowel({ sampleRate: FS, durationS: 0.4, f0: 150 });

describe('modulation worker host', () => {
  it('analyzes a source Recording', () => {
    const responses: ModulationResponse[] = [];
    const host = createModulationHost((r) => responses.push(r));
    host.handle({ type: 'analyze', jobId: 4, sampleRate: FS, samples: VOWEL.slice() });
    expect(responses).toEqual([{ type: 'analyzed', jobId: 4, analysis: analyzeSource(VOWEL, FS) }]);
  });

  it("analyzes a Derived Track's Recording around its F0 Shift", () => {
    const responses: ModulationResponse[] = [];
    const host = createModulationHost((r) => responses.push(r));
    host.handle({ type: 'analyze', jobId: 7, sampleRate: FS, samples: VOWEL.slice(), f0ShiftCents: 2400 });
    expect(responses).toEqual([{ type: 'analyzed', jobId: 7, analysis: analyzeSource(VOWEL, FS, 2400) }]);
  });

  it('modulates with a given analysis and returns the audio', () => {
    const responses: ModulationResponse[] = [];
    const host = createModulationHost((r) => responses.push(r));
    const analysis = analyzeSource(VOWEL, FS);
    const params = { f0ShiftCents: 700 };
    host.handle({ type: 'modulate', jobId: 5, sampleRate: FS, samples: VOWEL.slice(), params, analysis });
    expect(responses).toEqual([{ type: 'modulated', jobId: 5, samples: modulate(VOWEL, FS, params, analysis) }]);
  });

  it('reports failures for the job instead of throwing', () => {
    const responses: ModulationResponse[] = [];
    const host = createModulationHost((r) => responses.push(r));
    const analysis = analyzeSource(VOWEL, FS);
    host.handle({ type: 'modulate', jobId: 6, sampleRate: FS, samples: VOWEL.slice(), params: { f0ShiftCents: Number.NaN }, analysis });
    expect(responses).toEqual([{ type: 'error', jobId: 6, message: expect.any(String) }]);
  });
});
