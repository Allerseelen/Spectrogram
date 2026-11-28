import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import type { AudioOutput, PlayingSound } from './audioOutput';
import { ModulationPreview } from './modulationPreview';

class FakeOutput implements AudioOutput {
  readonly plays: { recording: Recording; offsetS: number; durationS: number; stopped: boolean; end: () => void }[] = [];
  now(): number { return 0; }
  start(recording: Recording, offsetS: number, durationS: number, onEnded: () => void): PlayingSound {
    const entry = { recording, offsetS, durationS, stopped: false, end: onEnded };
    this.plays.push(entry);
    return { startedAt: 0, stop: () => { entry.stopped = true; } };
  }
}

/** A modulator whose results the test releases by hand. */
class FakeModulator {
  readonly calls: { recording: Recording; params: ModulationParams; resolve: (r: Recording) => void; reject: (e: Error) => void }[] = [];
  readonly modulate = (recording: Recording, params: ModulationParams) =>
    new Promise<Recording>((resolve, reject) => { this.calls.push({ recording, params, resolve, reject }); });
}

const SOURCE: Recording = { sampleRate: 1000, samples: new Float32Array(2000) };
const SHIFTED: Recording = { sampleRate: 1000, samples: new Float32Array(2000).fill(0.1) };
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const output = new FakeOutput();
  const modulator = new FakeModulator();
  const preview = new ModulationPreview(output, modulator.modulate);
  return { output, modulator, preview };
}

describe('ModulationPreview', () => {
  it('computes the modulated audio, then plays all of it', async () => {
    const { output, modulator, preview } = setup();
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    expect(preview.state).toBe('computing');
    expect(modulator.calls[0]).toMatchObject({ recording: SOURCE, params: { f0ShiftCents: 400 } });
    expect(output.plays).toHaveLength(0);

    modulator.calls[0].resolve(SHIFTED);
    await flush();
    expect(preview.state).toBe('playing');
    expect(output.plays[0]).toMatchObject({ recording: SHIFTED, offsetS: 0, durationS: 2 });

    output.plays[0].end();
    expect(preview.state).toBe('idle');
  });

  it('Stop while computing means nothing plays', async () => {
    const { output, modulator, preview } = setup();
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    preview.stop();
    expect(preview.state).toBe('idle');
    modulator.calls[0].resolve(SHIFTED);
    await flush();
    expect(output.plays).toHaveLength(0);
    expect(preview.state).toBe('idle');
  });

  it('Stop while playing silences the Preview', async () => {
    const { output, modulator, preview } = setup();
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    modulator.calls[0].resolve(SHIFTED);
    await flush();
    preview.stop();
    expect(output.plays[0].stopped).toBe(true);
    expect(preview.state).toBe('idle');
  });

  it('a newer Preview replaces one still computing or playing', async () => {
    const { output, modulator, preview } = setup();
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    preview.preview(SOURCE, { f0ShiftCents: -400 });
    modulator.calls[0].resolve(SHIFTED);
    await flush();
    expect(output.plays).toHaveLength(0);
    const lower: Recording = { sampleRate: 1000, samples: new Float32Array(2000) };
    modulator.calls[1].resolve(lower);
    await flush();
    expect(output.plays.map((p) => p.recording)).toEqual([lower]);

    preview.preview(SOURCE, { f0ShiftCents: 1200 });
    expect(output.plays[0].stopped).toBe(true);
  });

  it('replays the same settings without computing them again', async () => {
    const { output, modulator, preview } = setup();
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    modulator.calls[0].resolve(SHIFTED);
    await flush();
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    expect(modulator.calls).toHaveLength(1);
    expect(output.plays.map((p) => p.recording)).toEqual([SHIFTED, SHIFTED]);
  });

  it('reports a failed computation and goes back to idle', async () => {
    const { modulator, preview } = setup();
    const errors: string[] = [];
    preview.onError((e) => errors.push(e.message));
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    modulator.calls[0].reject(new Error('boom'));
    await flush();
    expect(errors).toEqual(['boom']);
    expect(preview.state).toBe('idle');
  });

  it('notifies listeners of every state change', async () => {
    const { output, modulator, preview } = setup();
    const states: string[] = [];
    preview.onChange(() => states.push(preview.state));
    preview.preview(SOURCE, { f0ShiftCents: 400 });
    modulator.calls[0].resolve(SHIFTED);
    await flush();
    output.plays[0].end();
    expect(states).toEqual(['computing', 'playing', 'idle']);
  });
});
