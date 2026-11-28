import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import { DEFAULT_STACK_SETTINGS } from './stackSettings';
import { StackSettingsStore } from './settingsStore';
import { chooseTimeSpanPreset, fitTimeSpanToSignal, fitToSignal, holdNewTrack, holdRecording, timeSpanChoices } from './timeSpan';

function track(seconds: number, sampleRate = 48000): { recording: Recording } {
  return { recording: { sampleRate, samples: new Float32Array(Math.round(seconds * sampleRate)) } };
}

describe('Fit to signal', () => {
  it('yields the longest Track’s duration', () => {
    const tracks = [track(2.5), track(4.25, 44100), track(1)];
    expect(fitTimeSpanToSignal(tracks)).toBe(4.25);
  });

  it('ignores Tracks without audio, and has nothing to fit when no Track has any', () => {
    expect(fitTimeSpanToSignal([{ recording: null }, track(3)])).toBe(3);
    expect(fitTimeSpanToSignal([{ recording: null }])).toBeNull();
    expect(fitTimeSpanToSignal([track(0)])).toBeNull();
    expect(fitTimeSpanToSignal([])).toBeNull();
  });
});

describe('Time Span choices', () => {
  it('offers 10, 15, 30 and 60 s, with 10 s the default', () => {
    expect(DEFAULT_STACK_SETTINGS.timeSpanS).toBe(10);
    expect(timeSpanChoices(10)).toEqual([
      { seconds: 10, label: '10 s' },
      { seconds: 15, label: '15 s' },
      { seconds: 30, label: '30 s' },
      { seconds: 60, label: '60 s' },
    ]);
  });

  it('also lists a fitted Time Span, in order', () => {
    expect(timeSpanChoices(12.3456)).toEqual([
      { seconds: 10, label: '10 s' },
      { seconds: 12.3456, label: 'Fit: 12.35 s' },
      { seconds: 15, label: '15 s' },
      { seconds: 30, label: '30 s' },
      { seconds: 60, label: '60 s' },
    ]);
  });
});

describe('Recording limit', () => {
  it('is the Time Span preset just chosen', () => {
    const store = new StackSettingsStore();
    expect(store.settings.recordingLimitS).toBe(10);

    chooseTimeSpanPreset(store, 30);

    expect(store.settings.timeSpanS).toBe(30);
    expect(store.settings.recordingLimitS).toBe(30);
  });

  it('stays at the last chosen preset after Fit to signal', () => {
    const store = new StackSettingsStore();
    chooseTimeSpanPreset(store, 30);

    fitToSignal(store, [track(4.5)]);

    expect(store.settings.timeSpanS).toBe(4.5);
    expect(store.settings.recordingLimitS).toBe(30);
  });
});

describe('A new Track after Fit to signal', () => {
  it('widens the Time Span to fit when it is longer', () => {
    const store = new StackSettingsStore();
    chooseTimeSpanPreset(store, 30);
    fitToSignal(store, [track(4.5)]);

    holdNewTrack(store, track(12).recording);

    expect(store.settings.timeSpanS).toBe(12);
    expect(store.settings.recordingLimitS).toBe(30);
  });

  it('widens a fitted Time Span to the recording limit when recording starts, so live drawing stays on the axis', () => {
    const store = new StackSettingsStore();
    chooseTimeSpanPreset(store, 30);
    fitToSignal(store, [track(4.5)]);

    holdRecording(store);

    expect(store.settings.timeSpanS).toBe(30);
    expect(store.settings.recordingLimitS).toBe(30);
  });

  it('leaves a preset Time Span alone when recording starts', () => {
    const store = new StackSettingsStore();
    chooseTimeSpanPreset(store, 15);
    const before = store.settings;

    holdRecording(store);

    expect(store.settings).toBe(before);
  });

  it('leaves the Time Span alone when it fits', () => {
    const store = new StackSettingsStore();
    chooseTimeSpanPreset(store, 30);
    fitToSignal(store, [track(4.5)]);

    holdNewTrack(store, track(3).recording);

    expect(store.settings.timeSpanS).toBe(4.5);
  });
});
