import { describe, expect, it } from 'vitest';
import { InputLevelMeter } from './inputLevel';

describe('InputLevelMeter', () => {
  it('reads silence before any input', () => {
    const meter = new InputLevelMeter();
    const reading = meter.reading(0);
    expect(reading.levelDbfs).toBe(-Infinity);
    expect(reading.fraction).toBe(0);
    expect(reading.clipping).toBe(false);
  });

  it('shows the peak of the latest input in dBFS (full scale = 0 dB)', () => {
    const meter = new InputLevelMeter();
    meter.push(new Float32Array([0.01, -0.1, 0.05]), 0);
    expect(meter.reading(0).levelDbfs).toBeCloseTo(-20, 6);
    expect(meter.reading(0).fraction).toBeCloseTo(2 / 3, 6); // -20 dB on a -60..0 dB scale
    expect(meter.reading(0).clipping).toBe(false);
  });

  it('flags clipping when a sample reaches full scale, and holds the flag for a second', () => {
    const meter = new InputLevelMeter();
    meter.push(new Float32Array([0.2, -1, 0.3]), 1000);
    expect(meter.reading(1000).clipping).toBe(true);
    meter.push(new Float32Array([0.01]), 1500);
    expect(meter.reading(1900).clipping).toBe(true);
    expect(meter.reading(2100).clipping).toBe(false);
  });

  it('does not flag a loud but unclipped signal', () => {
    const meter = new InputLevelMeter();
    meter.push(new Float32Array([0.95, -0.98]), 0);
    expect(meter.reading(0).clipping).toBe(false);
  });

  it('falls back gradually after a loud input instead of jumping to the quieter level', () => {
    const meter = new InputLevelMeter();
    meter.push(new Float32Array([1 / 10]), 0); // -20 dBFS
    meter.push(new Float32Array([1 / 1000]), 250); // -60 dBFS a quarter-second later
    const level = meter.reading(250).levelDbfs;
    expect(level).toBeLessThan(-20);
    expect(level).toBeGreaterThan(-60);
    // After long enough the meter shows the real (quiet) level.
    expect(meter.reading(5000).levelDbfs).toBeCloseTo(-60, 6);
  });

  it('rises immediately to a louder input', () => {
    const meter = new InputLevelMeter();
    meter.push(new Float32Array([1 / 1000]), 0);
    meter.push(new Float32Array([1 / 10]), 20);
    expect(meter.reading(20).levelDbfs).toBeCloseTo(-20, 6);
  });

  it('starts fresh after reset', () => {
    const meter = new InputLevelMeter();
    meter.push(new Float32Array([1]), 0);
    meter.reset();
    expect(meter.reading(10).clipping).toBe(false);
    expect(meter.reading(10).fraction).toBe(0);
  });
});
