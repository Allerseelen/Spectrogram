import type { Stack } from '../stack/stack';
import type { StackSettingsStore } from '../stack/settingsStore';
import { fitTimeSpanToSignal, timeSpanChoices } from '../stack/timeSpan';

/**
 * Stack header controls for the SPEC §3 time axis: the Time Span selector
 * (10, 15, 30, 60 s, plus a fitted value) and **Fit to signal**. Changes go
 * through `store.update({ timeSpanS })`, which redraws every Track. Disabled
 * while the store is locked (recording); Fit to signal also while no Track
 * holds audio.
 */
export function createTimeSpanControls(store: StackSettingsStore, stack: Stack): HTMLElement {
  const label = document.createElement('label');
  label.className = 'setting';
  const select = document.createElement('select');
  select.className = 'time-span';
  label.append('Time Span ', select);

  const fit = document.createElement('button');
  fit.type = 'button';
  fit.className = 'preset-button fit-button';
  fit.textContent = 'Fit to signal';
  fit.title = 'Set the Time Span to the longest Track';

  const group = document.createElement('div');
  group.className = 'stack-settings time-span-settings';
  group.append(label, fit);

  function show(): void {
    const current = store.settings.timeSpanS;
    select.replaceChildren(...timeSpanChoices(current).map((c) => new Option(c.label, String(c.seconds))));
    select.value = String(current);
    select.disabled = store.locked;
    fit.disabled = store.locked || fitTimeSpanToSignal(stack.tracks) === null;
  }

  select.addEventListener('change', () => {
    const seconds = Number(select.value);
    if (Number.isFinite(seconds) && seconds > 0) store.update({ timeSpanS: seconds });
    show();
  });

  fit.addEventListener('click', () => {
    const seconds = fitTimeSpanToSignal(stack.tracks);
    if (seconds !== null) store.update({ timeSpanS: seconds });
    show();
  });

  store.subscribe(show);
  stack.subscribe((e) => {
    if (e.type === 'track-added' || e.type === 'track-changed' || e.type === 'track-removed') show();
  });
  show();
  return group;
}
