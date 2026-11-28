import { describe, expect, it } from 'vitest';
import { NARROWBAND, analysisForMode, type AnalysisSettings } from '../dsp/analysisSettings';
import { computeSpectrogram, type Spectrogram } from '../dsp/spectrogram';
import type { Recording } from '../audio/recorder';
import { GRAYSCALE } from '../render/colormap';
import { DEFAULT_STACK_SETTINGS, type StackSettings } from './stackSettings';
import { createStackRedraw, type RedrawableTrack } from './redraw';
import type { SettingsChange } from './settingsStore';

const SR = 16000;

function recording(seconds: number): Recording {
  const samples = new Float32Array(Math.round(seconds * SR));
  for (let n = 0; n < samples.length; n++) samples[n] = 0.5 * Math.sin((2 * Math.PI * 440 * n) / SR);
  return { sampleRate: SR, samples };
}

class FakeTrack implements RedrawableTrack {
  settings: StackSettings | null = null;
  spectrogram: Spectrogram | null = null;
  constructor(public recording: Recording | null) {}
  setSettings(s: StackSettings): void { this.settings = s; }
  setSpectrogram(s: Spectrogram | null): void { this.spectrogram = s; }
}

function change(patch: Partial<StackSettings>, previous: StackSettings = DEFAULT_STACK_SETTINGS): SettingsChange {
  return { settings: { ...previous, ...patch }, previous, locked: false };
}

const analyzeNow = async (rec: Recording, a: AnalysisSettings) => computeSpectrogram(rec.samples, rec.sampleRate, a);

describe('createStackRedraw', () => {
  it('redraws every Track with a new colormap without re-analysing', async () => {
    let analyses = 0;
    const redraw = createStackRedraw(async (rec, a) => { analyses++; return analyzeNow(rec, a); });
    const tracks = [new FakeTrack(recording(0.2)), new FakeTrack(recording(0.3)), new FakeTrack(null)];

    const c = change({ colormap: GRAYSCALE });
    await redraw(c, tracks);

    expect(analyses).toBe(0);
    for (const t of tracks) expect(t.settings).toBe(c.settings);
  });

  it('redraws every Track on a new Time Span without re-analysing', async () => {
    let analyses = 0;
    const redraw = createStackRedraw(async (rec, a) => { analyses++; return analyzeNow(rec, a); });
    const tracks = [new FakeTrack(recording(0.2)), new FakeTrack(recording(0.3)), new FakeTrack(null)];

    const c = change({ timeSpanS: 30 });
    await redraw(c, tracks);

    expect(analyses).toBe(0);
    for (const t of tracks) expect(t.settings?.timeSpanS).toBe(30);
  });

  it('shows the F0 contour on every Track (off by default) without re-analysing', async () => {
    expect(DEFAULT_STACK_SETTINGS.showF0Contour).toBe(false);
    let analyses = 0;
    const redraw = createStackRedraw(async (rec, a) => { analyses++; return analyzeNow(rec, a); });
    const tracks = [new FakeTrack(recording(0.2)), new FakeTrack(null)];

    await redraw(change({ showF0Contour: true }), tracks);

    expect(analyses).toBe(0);
    for (const t of tracks) expect(t.settings?.showF0Contour).toBe(true);
  });

  it('re-analyses every Track from its stored audio when the FFT Window Length changes', async () => {
    const redraw = createStackRedraw(analyzeNow);
    const tracks = [new FakeTrack(recording(0.2)), new FakeTrack(recording(0.5)), new FakeTrack(null)];

    await redraw(change({ analysis: NARROWBAND }), tracks);

    const expectedStep = computeSpectrogram(recording(0.1).samples, SR, NARROWBAND).timeStep;
    expect(tracks[0].spectrogram?.timeStep).toBe(expectedStep);
    expect(tracks[0].spectrogram?.duration).toBeCloseTo(0.2, 2);
    expect(tracks[1].spectrogram?.duration).toBeCloseTo(0.5, 2);
    expect(tracks[2].spectrogram).toBeNull();
  });

  it('keeps only the latest result when settings change again before analysis finishes', async () => {
    const pending: Array<{ a: AnalysisSettings; resolve: () => void }> = [];
    const redraw = createStackRedraw(
      (rec, a) => new Promise<Spectrogram>((res) => pending.push({ a, resolve: () => res(computeSpectrogram(rec.samples, SR, a)) })),
    );
    const track = new FakeTrack(recording(0.2));

    const first = change({ analysis: NARROWBAND });
    const p1 = redraw(first, [track]);
    const custom = analysisForMode('custom', 12);
    const p2 = redraw(change({ analysis: custom }, first.settings), [track]);

    pending[1].resolve();
    pending[0].resolve();
    await Promise.all([p1, p2]);

    const expected = computeSpectrogram(recording(0.1).samples, SR, custom).timeStep;
    expect(track.spectrogram?.timeStep).toBe(expected);
  });

  it('does not overwrite a Track whose Recording was replaced during analysis', async () => {
    let release!: () => void;
    const redraw = createStackRedraw(
      (rec, a) => new Promise<Spectrogram>((res) => { release = () => res(computeSpectrogram(rec.samples, SR, a)); }),
    );
    const track = new FakeTrack(recording(0.2));
    const done = redraw(change({ analysis: NARROWBAND }), [track]);

    track.recording = recording(0.4);
    release();
    await done;

    expect(track.spectrogram).toBeNull();
  });
});
