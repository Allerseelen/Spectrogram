/** App-wide keyboard shortcuts (SPEC §2, §6). */
export type ShortcutAction = 'record-new-track' | 'stop' | 'play-pause-selected';

/** The parts of a keydown event that decide the shortcut. */
export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly repeat: boolean;
  /** True when the key goes into a text input (e.g. a Track name being edited). */
  readonly inTextField: boolean;
}

export function shortcutAction(press: KeyPress): ShortcutAction | null {
  if (press.inTextField || press.repeat) return null;
  if (press.ctrlKey || press.metaKey || press.altKey) return null;
  switch (press.key) {
    case 'r':
    case 'R':
      return 'record-new-track';
    case 'Escape':
      return 'stop';
    case ' ':
      return press.shiftKey ? null : 'play-pause-selected'; // Shift+Space is Play Stack

    default:
      return null;
  }
}

/** Adapt a DOM keydown event. */
export function keyPressOf(event: KeyboardEvent): KeyPress {
  const target = event.target as HTMLElement | null;
  const inTextField =
    !!target && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
  return {
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    repeat: event.repeat,
    inTextField,
  };
}
