import { describe, expect, it } from 'vitest';
import { playbackShortcut } from './shortcuts';

const press = (key: string, extra: Partial<Parameters<typeof playbackShortcut>[0]> = {}) =>
  playbackShortcut({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, inTextField: false, ...extra });

describe('playback keyboard shortcuts', () => {
  it('Space plays or pauses the Selected Track', () => {
    expect(press(' ')).toBe('toggle');
  });

  it('Esc stops', () => {
    expect(press('Escape')).toBe('stop');
  });

  it('leaves Shift+Space (Play Stack) and other modified keys alone', () => {
    expect(press(' ', { shiftKey: true })).toBeNull();
    expect(press(' ', { ctrlKey: true })).toBeNull();
    expect(press(' ', { metaKey: true })).toBeNull();
    expect(press(' ', { altKey: true })).toBeNull();
  });

  it('leaves keys alone while typing in a text field (e.g. renaming a Track)', () => {
    expect(press(' ', { inTextField: true })).toBeNull();
    expect(press('Escape', { inTextField: true })).toBeNull();
  });

  it('ignores other keys', () => {
    expect(press('p')).toBeNull();
    expect(press('Enter')).toBeNull();
  });
});
