import { describe, expect, it } from 'vitest';
import { hzToScale, scaleToHz } from './frequencyScales';

// Reference values from Praat's hertzToBark / hertzToMel (research-frequency-scales.md).
const REFERENCE: Array<[hz: number, bark: number, mel: number]> = [
  [20, 0.2154, 19.6449],
  [100, 1.0727, 91.8797],
  [200, 2.1212, 170.5852],
  [500, 4.9592, 355.6449],
  [1000, 8.5114, 569.8506],
  [2000, 12.8975, 843.6617],
  [4000, 17.6173, 1162.1303],
  [5000, 19.163, 1271.3992],
  [8000, 22.4351, 1509.0726],
  [10000, 23.993, 1624.6796],
];

describe('frequency scales match Praat', () => {
  it.each(REFERENCE)('%d Hz is %f Bark', (hz, bark) => {
    expect(hzToScale('bark', hz)).toBeCloseTo(bark, 3);
  });

  it.each(REFERENCE)('%d Hz is (Bark %f) %f mel', (hz, _bark, mel) => {
    expect(hzToScale('mel', hz)).toBeCloseTo(mel, 3);
  });
});

describe('frequency scales round-trip', () => {
  // Log sweep 20 Hz - 24 kHz.
  const sweep = Array.from({ length: 61 }, (_, i) => 20 * 1200 ** (i / 60));

  it.each(['linear', 'log', 'bark', 'mel'] as const)('%s: Hz -> scale -> Hz returns the same frequency', (scale) => {
    for (const hz of sweep) {
      expect(Math.abs(scaleToHz(scale, hzToScale(scale, hz)) - hz) / hz).toBeLessThan(1e-9);
    }
  });

  it.each(['linear', 'log', 'bark', 'mel'] as const)('%s: increases with frequency', (scale) => {
    for (const hz of sweep) expect(hzToScale(scale, hz + 1)).toBeGreaterThan(hzToScale(scale, hz));
  });

  it('log: each octave is the same distance', () => {
    expect(hzToScale('log', 400) - hzToScale('log', 200)).toBeCloseTo(hzToScale('log', 4000) - hzToScale('log', 2000), 12);
  });
});
