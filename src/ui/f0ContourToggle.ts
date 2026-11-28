import type { StackSettingsStore } from '../stack/settingsStore';

/**
 * Stack header checkbox for the SPEC §10 F0 contour overlay: shows or hides
 * the contour on every Track via `store.update({ showF0Contour })`. Disabled
 * while the store is locked (recording), like the other Stack settings.
 */
export function createF0ContourToggle(store: StackSettingsStore): HTMLElement {
  const label = document.createElement('label');
  label.className = 'setting f0-contour-setting';
  label.title = 'Draw the measured F0 contour over every Spectrogram';
  const input = document.createElement('input');
  input.type = 'checkbox';
  label.append(input, ' F0 contour');

  function show(): void {
    input.checked = store.settings.showF0Contour;
    input.disabled = store.locked;
  }

  input.addEventListener('change', () => {
    store.update({ showF0Contour: input.checked });
    show();
  });

  store.subscribe(show);
  show();
  return label;
}
