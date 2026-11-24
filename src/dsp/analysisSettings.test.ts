import { describe, expect, it } from 'vitest';
import { NARROWBAND, WIDEBAND, analysisForMode, analysisLabel } from './analysisSettings';

describe('analysisForMode', () => {
  it('gives the fixed FFT Window Lengths for Wideband and Narrowband', () => {
    expect(analysisForMode('wideband', 12)).toEqual(WIDEBAND);
    expect(analysisForMode('narrowband', 12)).toEqual(NARROWBAND);
    expect(analysisLabel(analysisForMode('wideband', 12))).toBe('Wideband 4 ms');
    expect(analysisLabel(analysisForMode('narrowband', 12))).toBe('Narrowband 40 ms');
  });

  it('uses the given FFT Window Length for Custom', () => {
    expect(analysisLabel(analysisForMode('custom', 12))).toBe('Custom 12 ms');
  });

  it.each([
    [0, 1],
    [-5, 1],
    [250, 100],
    [2.54, 2.5],
  ])('keeps a Custom FFT Window Length of %f ms within 1–100 ms (-> %f)', (input, expected) => {
    expect(analysisForMode('custom', input).windowLengthMs).toBe(expected);
  });

  it('rejects a Custom FFT Window Length that is not a number', () => {
    expect(() => analysisForMode('custom', Number.NaN)).toThrow();
  });
});
