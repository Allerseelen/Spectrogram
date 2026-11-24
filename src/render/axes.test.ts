import { describe, expect, it } from 'vitest';
import { DEFAULT_FREQUENCY_AXIS, frequencyAxisTitle, frequencyTicks, frequencyToUnit, unitToFrequency } from './frequencyAxis';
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

  it('titles the axis in Hz', () => {
    expect(frequencyAxisTitle(DEFAULT_FREQUENCY_AXIS)).toBe('Frequency (Hz)');
  });
});

describe('time axis', () => {
  it('labels a 10 s Time Span in whole seconds', () => {
    const ticks = timeTicks(10);
    expect(ticks.map((t) => t.label)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(ticks[5].unit).toBeCloseTo(0.5, 10);
  });
});
