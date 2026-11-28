import { describe, expect, it } from 'vitest';
import { F0_SHIFT, formatCents } from './sliders';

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
