import { describe, expect, it } from 'vitest';
import { warnBeforeClose } from './closeWarning';

function close(target: EventTarget): Event {
  const event = new Event('beforeunload', { cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('warnBeforeClose', () => {
  it('asks the browser to warn when the Stack holds any Tracks', () => {
    const page = new EventTarget();
    warnBeforeClose(page, () => 1);
    expect(close(page).defaultPrevented).toBe(true);
  });

  it('lets the page close silently when the Stack is empty', () => {
    const page = new EventTarget();
    warnBeforeClose(page, () => 0);
    expect(close(page).defaultPrevented).toBe(false);
  });

  it('checks the Stack at close time, not when installed', () => {
    const page = new EventTarget();
    let tracks = 0;
    warnBeforeClose(page, () => tracks);
    tracks = 2;
    expect(close(page).defaultPrevented).toBe(true);
  });
});
