/** App-wide keyboard shortcuts (SPEC §2, §6). */
export type ShortcutAction = 'record-new-track' | 'stop' | 'play-pause-selected' | 'play-stack';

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
      return press.shiftKey ? 'play-stack' : 'play-pause-selected';

    default:
      return null;
  }
}

/** The parts of a focused element that decide whether it takes typed text. */
export interface FocusTarget {
  readonly tagName: string;
  /** An input's `type` (empty or absent for other elements). */
  readonly type?: string;
  readonly isContentEditable: boolean;
}

/** Input types that do not take typed text: shortcuts still work while they have focus. */
const NON_TEXT_INPUT_TYPES = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'file', 'color', 'hidden']);

/**
 * Whether keys typed while `target` has focus go into it as text (text-like
 * inputs, textareas, contenteditable). Sliders, checkboxes, selects and
 * buttons do not, so shortcuts stay live there.
 */
export function isTextEntry(target: FocusTarget | null): boolean {
  if (!target) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA') return true;
  return target.tagName === 'INPUT' && !NON_TEXT_INPUT_TYPES.has((target.type ?? '').toLowerCase());
}

/** Adapt a DOM keydown event. */
export function keyPressOf(event: KeyboardEvent): KeyPress {
  const target = event.target instanceof HTMLElement ? event.target : null;
  const inTextField = isTextEntry(target && { tagName: target.tagName, type: (target as HTMLInputElement).type, isContentEditable: target.isContentEditable });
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
