import type { Stack } from '../stack/stack';
import { stackSizeWarning } from '../stack/trackManagement';

/**
 * A non-blocking banner shown while the Stack has more Tracks than a
 * projector can show legibly (SPEC §1). It never stops adding Tracks.
 */
export function createStackSizeWarning(stack: Stack): HTMLElement {
  const element = document.createElement('p');
  element.className = 'stack-warning';
  element.setAttribute('role', 'status');
  const update = (): void => {
    const message = stackSizeWarning(stack.tracks.length);
    element.textContent = message ?? '';
    element.hidden = message === null;
  };
  update();
  stack.subscribe((e) => {
    if (e.type === 'track-added' || e.type === 'track-removed') update();
  });
  return element;
}
