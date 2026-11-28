import { describe, expect, it } from 'vitest';
import { shortcutAction, type KeyPress } from './keyboard';

function press(key: string, extra: Partial<KeyPress> = {}): KeyPress {
  return { key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, inTextField: false, ...extra };
}

describe('shortcutAction', () => {
  it('maps R (either case) to Record new Track', () => {
    expect(shortcutAction(press('r'))).toBe('record-new-track');
    expect(shortcutAction(press('R', { shiftKey: true }))).toBe('record-new-track');
  });

  it('maps Esc to stop', () => {
    expect(shortcutAction(press('Escape'))).toBe('stop');
  });

  it('leaves browser shortcuts like Ctrl+R alone', () => {
    expect(shortcutAction(press('r', { ctrlKey: true }))).toBeNull();
    expect(shortcutAction(press('r', { metaKey: true }))).toBeNull();
    expect(shortcutAction(press('r', { altKey: true }))).toBeNull();
  });

  it('ignores keys typed into a text field, such as a Track name', () => {
    expect(shortcutAction(press('r', { inTextField: true }))).toBeNull();
    expect(shortcutAction(press('Escape', { inTextField: true }))).toBeNull();
  });

  it('ignores auto-repeat so holding R does not start a second recording', () => {
    expect(shortcutAction(press('r', { repeat: true }))).toBeNull();
  });

  it('maps Space to play/pause the Selected Track', () => {
    expect(shortcutAction(press(' '))).toBe('play-pause-selected');
  });

  it('maps Shift+Space to Play Stack', () => {
    expect(shortcutAction(press(' ', { shiftKey: true }))).toBe('play-stack');
  });

  it('leaves held Space and Space in a text field alone', () => {
    expect(shortcutAction(press(' ', { repeat: true }))).toBeNull();
    expect(shortcutAction(press(' ', { shiftKey: true, repeat: true }))).toBeNull();
    expect(shortcutAction(press(' ', { inTextField: true }))).toBeNull();
  });

  it('ignores other keys', () => {
    expect(shortcutAction(press('x'))).toBeNull();
  });
});
