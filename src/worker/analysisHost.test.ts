import { describe, expect, it } from 'vitest';
import { createAnalysisHost } from './analysisHost';
import type { AnalysisResponse } from './protocol';
import { computeSpectrogram } from '../dsp/spectrogram';
import { WIDEBAND } from '../dsp/analysisSettings';

describe('analysis worker host', () => {
  it('streams frames for a job and marks the last batch final', () => {
    const sr = 8000;
    const audio = new Float32Array(sr);
    for (let n = 0; n < audio.length; n++) audio[n] = Math.sin((2 * Math.PI * 440 * n) / sr);

    const responses: AnalysisResponse[] = [];
    const host = createAnalysisHost((r) => responses.push(r));
    host.handle({ type: 'start', jobId: 7, sampleRate: sr, settings: WIDEBAND });
    host.handle({ type: 'samples', jobId: 7, samples: audio.slice(0, 4000) });
    host.handle({ type: 'samples', jobId: 7, samples: audio.slice(4000) });
    host.handle({ type: 'finish', jobId: 7 });

    const frames = responses.filter((r) => r.type === 'frames');
    expect(frames.every((r) => r.jobId === 7)).toBe(true);
    expect(frames.at(-1)).toMatchObject({ final: true });
    expect(frames.slice(0, -1).every((r) => !r.final)).toBe(true);

    const total = frames.reduce((n, r) => n + r.frames.length, 0);
    const expected = computeSpectrogram(audio, sr, WIDEBAND);
    expect(total).toBe(expected.frameCount * expected.binCount);
  });

  it('reports an error for samples sent to an unknown job', () => {
    const responses: AnalysisResponse[] = [];
    const host = createAnalysisHost((r) => responses.push(r));
    host.handle({ type: 'samples', jobId: 3, samples: new Float32Array(10) });
    expect(responses).toEqual([{ type: 'error', jobId: 3, message: expect.any(String) }]);
  });

  it('drops a cancelled job', () => {
    const responses: AnalysisResponse[] = [];
    const host = createAnalysisHost((r) => responses.push(r));
    host.handle({ type: 'start', jobId: 1, sampleRate: 8000, settings: WIDEBAND });
    host.handle({ type: 'cancel', jobId: 1 });
    host.handle({ type: 'finish', jobId: 1 });
    expect(responses.map((r) => r.type)).toEqual(['error']);
  });
});
