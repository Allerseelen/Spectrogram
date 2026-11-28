import type { Recording } from '../audio/recorder';
import type { StackSettingsStore } from './settingsStore';

/** The preset Time Spans in seconds (SPEC §3). The default is in stackSettings.ts. */
export const TIME_SPAN_PRESETS_S: readonly number[] = [10, 15, 30, 60];

export interface TimeSpanChoice {
  readonly seconds: number;
  readonly label: string;
}

/**
 * What the Time Span selector offers: the presets, plus `current` (labelled
 * as fitted) when Fit to signal set a value that is not a preset.
 */
export function timeSpanChoices(current: number): TimeSpanChoice[] {
  const choices = TIME_SPAN_PRESETS_S.map((seconds) => ({ seconds, label: `${seconds} s` }));
  if (!TIME_SPAN_PRESETS_S.includes(current)) {
    choices.push({ seconds: current, label: `Fit: ${current.toFixed(2)} s` });
    choices.sort((a, b) => a.seconds - b.seconds);
  }
  return choices;
}

/**
 * Fit to signal (SPEC §3): the Time Span that just holds the longest Track,
 * in seconds. Tracks without audio are ignored; null when no Track has any.
 */
export function fitTimeSpanToSignal(tracks: Iterable<{ readonly recording: Recording | null }>): number | null {
  let longest = 0;
  for (const { recording } of tracks) {
    if (recording) longest = Math.max(longest, recording.samples.length / recording.sampleRate);
  }
  return longest > 0 ? longest : null;
}

/** Choose a Time Span preset: it sets the time axis and caps new Recordings. */
export function chooseTimeSpanPreset(store: StackSettingsStore, seconds: number): void {
  store.update({ timeSpanS: seconds, recordingLimitS: seconds });
}

/**
 * Fit to signal: set the Time Span to the longest Track. The recording
 * limit stays at the last chosen preset. No-op when no Track has audio.
 */
export function fitToSignal(store: StackSettingsStore, tracks: Iterable<{ readonly recording: Recording | null }>): void {
  const seconds = fitTimeSpanToSignal(tracks);
  if (seconds !== null) store.update({ timeSpanS: seconds });
}

/**
 * Recording is about to start: if the Time Span is narrower than the
 * recording limit (only possible after Fit to signal), widen it to the
 * limit so the live Spectrogram stays on the axis. Call before locking.
 */
export function holdRecording(store: StackSettingsStore): void {
  const { timeSpanS, recordingLimitS } = store.settings;
  if (timeSpanS < recordingLimitS) store.update({ timeSpanS: recordingLimitS });
}

/**
 * A new Track just finished recording: if it runs past the Time Span (only
 * possible after Fit to signal), widen the Time Span to fit it.
 */
export function holdNewTrack(store: StackSettingsStore, recording: Recording): void {
  const seconds = recording.samples.length / recording.sampleRate;
  if (seconds > store.settings.timeSpanS) store.update({ timeSpanS: seconds });
}
