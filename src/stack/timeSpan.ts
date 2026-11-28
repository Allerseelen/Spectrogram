import type { Recording } from '../audio/recorder';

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
