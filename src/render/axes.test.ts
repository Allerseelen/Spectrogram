import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREQUENCY_AXIS,
  FREQUENCY_PRESETS,
  frequencyAxisTitle,
  withFrequencyRange,
  frequencyTicks,
  frequencyToUnit,
  unitToFrequency,
  type FrequencyAxis,
} from './frequencyAxis';
import { timeTicks } from './timeAxis';

describe('frequency axis (linear, default 20 Hz - 10 kHz)', () => {
  it('maps the range ends to the bottom and top of the Track', () => {
    expect(DEFAULT_FREQUENCY_AXIS).toMatchObject({ minHz: 20, maxHz: 10000, scale: 'linear' });
    expect(frequencyToUnit(DEFAULT_FREQUENCY_AXIS, 20)).toBe(0);
    expect(frequencyToUnit(DEFAULT_FREQUENCY_AXIS, 10000)).toBe(1);
    expect(frequencyToUnit(DEFAULT_FREQUENCY_AXIS, 5010)).toBeCloseTo(0.5, 10);
  });

  it('inverts the mapping', () => {
    expect(unitToFrequency(DEFAULT_FREQUENCY_AXIS, 0.25)).toBeCloseTo(2515, 6);
  });

  it('labels ticks in Hz every 1000 Hz', () => {
    expect(frequencyTicks(DEFAULT_FREQUENCY_AXIS).map((t) => t.label)).toEqual([
      '1000', '2000', '3000', '4000', '5000', '6000', '7000', '8000', '9000', '10000',
    ]);
  });

  it('labels a 20 - 500 Hz F0 view in round tens of Hz', () => {
    const labels = frequencyTicks({ scale: 'linear', minHz: 20, maxHz: 500 }, 400, 40).map((t) => t.label);
    expect(labels).toEqual(['50', '100', '150', '200', '250', '300', '350', '400', '450', '500']);
  });

  it('titles the axis in Hz', () => {
    expect(frequencyAxisTitle(DEFAULT_FREQUENCY_AXIS)).toBe('Frequency (Hz)');
  });
});

describe('frequency axis on Log, Bark and Mel scales', () => {
  const log: FrequencyAxis = { scale: 'log', minHz: 20, maxHz: 10000 };
  const bark: FrequencyAxis = { scale: 'bark', minHz: 20, maxHz: 10000 };

  it('Log: the geometric mean of the range sits halfway up', () => {
    expect(frequencyToUnit(log, Math.sqrt(20 * 10000))).toBeCloseTo(0.5, 12);
    expect(unitToFrequency(log, 0.5)).toBeCloseTo(Math.sqrt(20 * 10000), 9);
  });

  it('Bark: 1 kHz sits where Praat puts it, about a third of the way up', () => {
    // Praat: 20 Hz = 0.2154 Bark, 1 kHz = 8.5114 Bark, 10 kHz = 23.9930 Bark.
    expect(frequencyToUnit(bark, 1000)).toBeCloseTo((8.5114 - 0.2154) / (23.993 - 0.2154), 4);
  });

  it('keeps the range ends at the bottom and top on every scale', () => {
    for (const scale of ['log', 'bark', 'mel'] as const) {
      const axis: FrequencyAxis = { scale, minHz: 20, maxHz: 5000 };
      expect(frequencyToUnit(axis, 20)).toBeCloseTo(0, 12);
      expect(frequencyToUnit(axis, 5000)).toBeCloseTo(1, 12);
      expect(unitToFrequency(axis, frequencyToUnit(axis, 1234))).toBeCloseTo(1234, 6);
    }
  });

  const labels = (axis: FrequencyAxis) => frequencyTicks(axis, 400, 40).map((t) => t.label);

  it('Log: ticks follow the 1-2-5 pattern in Hz', () => {
    expect(labels(log)).toEqual(['20', '50', '100', '200', '500', '1000', '2000', '5000', '10000']);
  });

  it('Bark and Mel: dense round values low down, sparse ones high up, all in Hz', () => {
    expect(labels(bark)).toEqual(['200', '500', '1000', '2000', '3000', '5000', '10000']);
    expect(labels({ scale: 'mel', minHz: 20, maxHz: 10000 })).toEqual(['200', '500', '1000', '2000', '3000', '5000', '10000']);
  });

  it('places ticks by the scale and never closer than the minimum label spacing', () => {
    for (const scale of ['linear', 'log', 'bark', 'mel'] as const) {
      for (const [minHz, maxHz] of [[20, 10000], [20, 5000], [20, 500], [300, 3500], [1000, 1200]]) {
        const axis: FrequencyAxis = { scale, minHz, maxHz };
        const ticks = frequencyTicks(axis, 250, 30);
        expect(ticks.length, `${scale} ${minHz}-${maxHz}`).toBeGreaterThanOrEqual(2);
        for (const t of ticks) {
          expect(t.value).toBeGreaterThanOrEqual(minHz);
          expect(t.value).toBeLessThanOrEqual(maxHz);
          expect(t.unit).toBeCloseTo(frequencyToUnit(axis, t.value), 12);
          expect(t.label).toBe(String(t.value));
        }
        for (let i = 1; i < ticks.length; i++) {
          expect(ticks[i].value).toBeGreaterThan(ticks[i - 1].value);
          expect((ticks[i].unit - ticks[i - 1].unit) * 250).toBeGreaterThanOrEqual(30 - 1e-9);
        }
      }
    }
  });

  it('names the scale in the axis title', () => {
    expect(frequencyAxisTitle(bark)).toBe('Frequency (Hz, Bark scale)');
    expect(frequencyAxisTitle(log)).toBe('Frequency (Hz, Log scale)');
    expect(frequencyAxisTitle({ scale: 'mel', minHz: 20, maxHz: 10000 })).toBe('Frequency (Hz, Mel scale)');
  });
});

describe('frequency range', () => {
  const bark: FrequencyAxis = { scale: 'bark', minHz: 20, maxHz: 10000 };

  it('offers the three presets from the spec, narrowest first', () => {
    expect(FREQUENCY_PRESETS.map((p) => [p.label, p.minHz, p.maxHz])).toEqual([
      ['20 – 500 Hz', 20, 500],
      ['20 Hz – 5 kHz', 20, 5000],
      ['20 Hz – 10 kHz', 20, 10000],
    ]);
  });

  it('accepts an edited range and keeps the scale', () => {
    expect(withFrequencyRange(bark, 50, 4000)).toEqual({ scale: 'bark', minHz: 50, maxHz: 4000 });
  });

  it('never goes below 20 Hz', () => {
    expect(withFrequencyRange(bark, 0, 5000)).toEqual({ scale: 'bark', minHz: 20, maxHz: 5000 });
    expect(withFrequencyRange(bark, -100, 5000).minHz).toBe(20);
  });

  it('keeps the previous range when max is not above min or a value is not a number', () => {
    expect(withFrequencyRange(bark, 5000, 5000)).toBe(bark);
    expect(withFrequencyRange(bark, 6000, 5000)).toBe(bark);
    expect(withFrequencyRange(bark, 20, 10)).toBe(bark);
    expect(withFrequencyRange(bark, Number.NaN, 5000)).toBe(bark);
  });
});

describe('time axis', () => {
  it('labels a 10 s Time Span in whole seconds', () => {
    const ticks = timeTicks({ startS: 0, endS: 10 });
    expect(ticks.map((t) => t.label)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(ticks[5].unit).toBeCloseTo(0.5, 10);
  });
});
