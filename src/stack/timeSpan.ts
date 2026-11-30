import { durationS, type Recording } from '../audio/recording';
import type { StackSettingsStore } from './settingsStore';

/** The preset Time Spans in seconds (SPEC §3). The default is in stackSettings.ts. */
export const TIME_SPAN_PRESETS_S: readonly number[] = [5, 10, 15, 30, 60];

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
    if (recording) longest = Math.max(longest, durationS(recording));
  }
  return longest > 0 ? longest : null;
}

/** Choose a Time Span preset: it sets how much of the time axis shows, not how long recording runs. */
export function chooseTimeSpanPreset(store: StackSettingsStore, seconds: number): void {
  store.update({ timeSpanS: seconds });
}

/** Fit to signal: set the Time Span to the longest Track. No-op when no Track has audio. */
export function fitToSignal(store: StackSettingsStore, tracks: Iterable<{ readonly recording: Recording | null }>): void {
  const seconds = fitTimeSpanToSignal(tracks);
  if (seconds !== null) store.update({ timeSpanS: seconds });
}

/**
 * A new Track was just recorded or imported: if it runs past the Time
 * Span, widen the Time Span to fit it, so the whole Recording shows.
 */
export function holdNewTrack(store: StackSettingsStore, recording: Recording): void {
  const seconds = durationS(recording);
  if (seconds > store.settings.timeSpanS) store.update({ timeSpanS: seconds });
}
