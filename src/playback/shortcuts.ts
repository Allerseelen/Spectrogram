/** The parts of a keydown that decide a playback shortcut. */
export interface KeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  /** Focus is in a text input or editable element. */
  readonly inTextField: boolean;
}

export type PlaybackCommand = 'toggle' | 'stop';

/**
 * SPEC §6: Space plays/pauses the Selected Track, Esc stops playback.
 * Shift+Space is left for Play Stack.
 */
export function playbackShortcut(press: KeyPress): PlaybackCommand | null {
  if (press.inTextField) return null;
  if (press.shiftKey || press.ctrlKey || press.altKey || press.metaKey) return null;
  if (press.key === ' ') return 'toggle';
  if (press.key === 'Escape') return 'stop';
  return null;
}
