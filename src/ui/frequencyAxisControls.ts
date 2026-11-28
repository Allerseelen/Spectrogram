import { FREQUENCY_PRESETS, MIN_FREQUENCY_HZ, withFrequencyRange, type FrequencyScaleId } from '../render/frequencyAxis';
import { FREQUENCY_SCALES } from '../render/frequencyScales';
import type { StackSettingsStore } from '../stack/settingsStore';

/**
 * Stack header controls for the SPEC §5 frequency axis: scale selector
 * (Linear, Log, Bark, Mel), editable min and max in Hz, and range presets.
 * Every change goes through `store.update({ frequencyAxis })`, which redraws
 * all Tracks. Disabled while the store is locked (recording).
 */
export function createFrequencyAxisControls(store: StackSettingsStore): HTMLElement {
  const scaleLabel = document.createElement('label');
  scaleLabel.className = 'setting';
  const scale = document.createElement('select');
  for (const { id, name } of FREQUENCY_SCALES) scale.append(new Option(name, id));
  scaleLabel.append('Scale ', scale);

  const minHz = hzInput('Minimum frequency (Hz)');
  const maxHz = hzInput('Maximum frequency (Hz)');
  const range = document.createElement('span');
  range.className = 'frequency-range';
  range.append(minHz, '–', maxHz, 'Hz');

  const presets = FREQUENCY_PRESETS.map((preset) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'preset-button';
    button.textContent = preset.label;
    button.addEventListener('click', () => {
      store.update({ frequencyAxis: withFrequencyRange(store.settings.frequencyAxis, preset.minHz, preset.maxHz) });
      show();
    });
    return button;
  });

  const group = document.createElement('div');
  group.className = 'stack-settings frequency-axis-settings';
  group.append(scaleLabel, range, ...presets);

  function show(): void {
    const axis = store.settings.frequencyAxis;
    scale.value = axis.scale;
    if (document.activeElement !== minHz) minHz.value = String(axis.minHz);
    if (document.activeElement !== maxHz) maxHz.value = String(axis.maxHz);
    for (const el of [scale, minHz, maxHz, ...presets]) el.disabled = store.locked;
  }

  scale.addEventListener('change', () => {
    store.update({ frequencyAxis: { ...store.settings.frequencyAxis, scale: scale.value as FrequencyScaleId } });
    show();
  });

  for (const input of [minHz, maxHz]) {
    input.addEventListener('change', () => {
      store.update({ frequencyAxis: withFrequencyRange(store.settings.frequencyAxis, minHz.valueAsNumber, maxHz.valueAsNumber) });
      // Show what was accepted (e.g. 20 Hz after typing 5, or the old range after an invalid edit).
      const axis = store.settings.frequencyAxis;
      minHz.value = String(axis.minHz);
      maxHz.value = String(axis.maxHz);
      show();
    });
  }

  store.subscribe(show);
  show();
  return group;
}

function hzInput(name: string): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'frequency-input';
  input.min = String(MIN_FREQUENCY_HZ);
  input.step = '1';
  input.setAttribute('aria-label', name);
  return input;
}
