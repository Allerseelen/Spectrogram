import { describe, expect, it } from 'vitest';
import { F0_SHIFT, FORMANT_SCALE, formatCents, formatScale, positionToScale, scaleToPosition } from './sliders';

describe('Formant Dispersion Scale slider', () => {
  it('runs from 0.25x to 4x, defaults to 1.0x and marks 0.8x to 1.25x as normal speech', () => {
    expect(FORMANT_SCALE).toMatchObject({ min: 0.25, max: 4, default: 1, normalZone: [0.8, 1.25] });
  });

  it('is logarithmic: 1x sits in the middle and halving mirrors doubling', () => {
    expect(scaleToPosition(0.25)).toBe(0);
    expect(scaleToPosition(1)).toBeCloseTo(0.5);
    expect(scaleToPosition(4)).toBe(1);
    expect(scaleToPosition(2) - 0.5).toBeCloseTo(0.5 - scaleToPosition(0.5));
  });

  it('maps positions back to k in steps of 0.01, clamped to the range', () => {
    expect(positionToScale(0.5)).toBe(1);
    expect(positionToScale(scaleToPosition(1.15))).toBe(1.15);
    expect(positionToScale(scaleToPosition(0.8))).toBe(0.8);
    expect(positionToScale(0)).toBe(0.25);
    expect(positionToScale(1)).toBe(4);
    expect(positionToScale(0.61)).toBe(1.36);
  });

  it('formats k as a factor with two decimals', () => {
    expect(formatScale(1.15)).toBe('×1.15');
    expect(formatScale(1)).toBe('×1.00');
    expect(formatScale(0.25)).toBe('×0.25');
  });
});

describe('F0 Shift slider', () => {
  it('runs from -2400 to +2400 cents, defaults to 0 and marks ±1200 as normal speech', () => {
    expect(F0_SHIFT).toMatchObject({ min: -2400, max: 2400, default: 0, normalZone: [-1200, 1200] });
  });

  it('formats cents with a sign and the cent symbol', () => {
    expect(formatCents(400)).toBe('+400¢');
    expect(formatCents(-1200)).toBe('−1200¢');
    expect(formatCents(0)).toBe('0¢');
    expect(formatCents(12.6)).toBe('+13¢');
  });
});
