import {
  MAX_WINDOW_LENGTH_MS,
  MIN_WINDOW_LENGTH_MS,
  analysisForMode,
  analysisLabel,
  type AnalysisMode,
} from '../dsp/analysisSettings';
import { GRAYSCALE, INFERNO, type Colormap } from '../render/colormap';
import type { StackSettingsStore } from '../stack/settingsStore';

const COLORMAPS: ReadonlyArray<readonly [string, string, Colormap]> = [
  ['inferno', 'Inferno', INFERNO],
  ['grayscale', 'Grayscale', GRAYSCALE],
];

/**
 * Stack header controls for SPEC §5 analysis and color settings: the active
 * mode label ("Wideband 4 ms"), the mode selector with a Custom FFT Window
 * Length field, and the colormap toggle. All are disabled while the store is
 * locked (recording). Returns the elements to place in the Stack header.
 */
export function createSettingsControls(store: StackSettingsStore): HTMLElement[] {
  const label = document.createElement('span');
  label.className = 'analysis-mode';

  const mode = select('Analysis mode', [
    ['wideband', 'Wideband (4 ms)'],
    ['narrowband', 'Narrowband (40 ms)'],
    ['custom', 'Custom'],
  ]);

  const custom = document.createElement('input');
  custom.type = 'number';
  custom.className = 'custom-window';
  custom.min = String(MIN_WINDOW_LENGTH_MS);
  custom.max = String(MAX_WINDOW_LENGTH_MS);
  custom.step = '0.1';
  custom.setAttribute('aria-label', 'FFT Window Length (ms)');
  const customUnit = document.createElement('span');
  customUnit.textContent = 'ms';
  const customGroup = document.createElement('span');
  customGroup.className = 'custom-window-group';
  customGroup.append(custom, customUnit);

  const colormap = select('Colormap', COLORMAPS.map(([value, text]) => [value, text] as const));

  const group = document.createElement('div');
  group.className = 'stack-settings';
  group.append(mode.wrapper, customGroup, colormap.wrapper);

  function show(): void {
    const { analysis } = store.settings;
    label.textContent = analysisLabel(analysis);
    mode.input.value = analysis.mode;
    customGroup.hidden = analysis.mode !== 'custom';
    if (document.activeElement !== custom) custom.value = String(analysis.windowLengthMs);
    colormap.input.value = COLORMAPS.find(([, , map]) => map === store.settings.colormap)?.[0] ?? 'inferno';
    for (const el of [mode.input, custom, colormap.input]) el.disabled = store.locked;
  }

  mode.input.addEventListener('change', () => {
    const chosen = mode.input.value as AnalysisMode;
    // Switching to Custom starts from the current FFT Window Length.
    store.update({ analysis: analysisForMode(chosen, store.settings.analysis.windowLengthMs) });
    show();
    if (chosen === 'custom') custom.focus();
  });

  custom.addEventListener('change', () => {
    const ms = custom.valueAsNumber;
    if (Number.isFinite(ms)) store.update({ analysis: analysisForMode('custom', ms) });
    custom.value = String(store.settings.analysis.windowLengthMs);
    show();
  });

  colormap.input.addEventListener('change', () => {
    const entry = COLORMAPS.find(([value]) => value === colormap.input.value);
    if (entry) store.update({ colormap: entry[2] });
    show();
  });

  store.subscribe(show);
  show();
  return [label, group];
}

function select(name: string, options: ReadonlyArray<readonly [string, string]>) {
  const wrapper = document.createElement('label');
  wrapper.className = 'setting';
  const input = document.createElement('select');
  for (const [value, text] of options) input.append(new Option(text, value));
  wrapper.append(`${name} `, input);
  return { wrapper, input };
}
