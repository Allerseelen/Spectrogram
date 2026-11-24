import { describe, expect, it } from 'vitest';
import { NARROWBAND, WIDEBAND } from '../dsp/analysisSettings';
import { GRAYSCALE, INFERNO } from '../render/colormap';
import { DEFAULT_STACK_SETTINGS } from './stackSettings';
import { StackSettingsStore, type SettingsChange } from './settingsStore';

describe('StackSettingsStore', () => {
  it('starts with Wideband and Inferno', () => {
    const store = new StackSettingsStore();
    expect(store.settings.analysis).toEqual(WIDEBAND);
    expect(store.settings.colormap).toBe(INFERNO);
    expect(store.locked).toBe(false);
  });

  it('applies a change and tells subscribers the new and previous settings', () => {
    const store = new StackSettingsStore();
    const seen: SettingsChange[] = [];
    store.subscribe((c) => seen.push(c));

    expect(store.update({ analysis: NARROWBAND })).toBe(true);

    expect(store.settings.analysis).toEqual(NARROWBAND);
    expect(store.settings.colormap).toBe(INFERNO);
    expect(seen).toHaveLength(1);
    expect(seen[0].settings.analysis).toEqual(NARROWBAND);
    expect(seen[0].previous).toBe(DEFAULT_STACK_SETTINGS);
  });

  it('ignores a change that sets the values already in place', () => {
    const store = new StackSettingsStore();
    const seen: SettingsChange[] = [];
    store.subscribe((c) => seen.push(c));

    expect(store.update({ analysis: { mode: 'wideband', windowLengthMs: 4 }, colormap: INFERNO })).toBe(false);
    expect(seen).toHaveLength(0);
  });

  it('locks every setting while recording', () => {
    const store = new StackSettingsStore();
    store.setLocked(true);

    expect(store.update({ colormap: GRAYSCALE })).toBe(false);
    expect(store.update({ analysis: NARROWBAND })).toBe(false);
    expect(store.settings).toBe(DEFAULT_STACK_SETTINGS);

    store.setLocked(false);
    expect(store.update({ colormap: GRAYSCALE })).toBe(true);
  });

  it('tells subscribers when the lock changes, so controls can be disabled', () => {
    const store = new StackSettingsStore();
    const seen: SettingsChange[] = [];
    store.subscribe((c) => seen.push(c));

    store.setLocked(true);
    store.setLocked(true);
    store.setLocked(false);

    expect(seen.map((c) => c.locked)).toEqual([true, false]);
    expect(seen.every((c) => c.settings === c.previous)).toBe(true);
  });

  it('stops notifying after unsubscribe', () => {
    const store = new StackSettingsStore();
    const seen: SettingsChange[] = [];
    const unsubscribe = store.subscribe((c) => seen.push(c));
    unsubscribe();
    store.update({ colormap: GRAYSCALE });
    expect(seen).toHaveLength(0);
  });
});
