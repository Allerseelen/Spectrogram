import type { Stack } from '../stack/stack';
import { exportStackPng } from './stackExport';
import type { StackView } from './stackView';

/** "Export PNG" in the Stack header (SPEC §8); disabled while the Stack is empty. */
export function createExportStackButton(
  stack: Stack,
  stackView: StackView,
  status: (message: string) => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'export-stack';
  button.textContent = 'Export PNG';
  const refresh = () => { button.disabled = stack.tracks.length === 0; };
  refresh();
  stack.subscribe((e) => {
    if (e.type === 'track-added' || e.type === 'track-removed') refresh();
  });
  button.addEventListener('click', () => {
    exportStackPng(stackView.trackImages()).catch((err) => {
      status(`Export failed: ${(err as Error).message}`);
    });
  });
  return button;
}
