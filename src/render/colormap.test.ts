import { describe, expect, it } from 'vitest';
import { GRAYSCALE, INFERNO, colorAt } from './colormap';

describe('Grayscale colormap', () => {
  it('runs from white (quietest) to black (Track peak), as in Praat', () => {
    expect(colorAt(GRAYSCALE, 0)).toEqual([255, 255, 255]);
    expect(colorAt(GRAYSCALE, 1)).toEqual([0, 0, 0]);
  });

  it('is gray and gets darker with level', () => {
    let previous = 256;
    for (let i = 0; i <= 255; i++) {
      const [r, g, b] = colorAt(GRAYSCALE, i / 255);
      expect(g).toBe(r);
      expect(b).toBe(r);
      expect(r).toBeLessThan(previous);
      previous = r;
    }
  });
});

// Reference values from matplotlib's inferno colormap, scaled to 0..255.
const REFERENCE: Array<[number, [number, number, number]]> = [
  [0, [0, 0, 4]],
  [0.5, [188, 55, 84]],
  [1, [252, 255, 164]],
];

describe('Inferno colormap', () => {
  it.each(REFERENCE)('matches matplotlib inferno at %f', (t, rgb) => {
    const [r, g, b] = colorAt(INFERNO, t);
    expect(Math.abs(r - rgb[0])).toBeLessThanOrEqual(6);
    expect(Math.abs(g - rgb[1])).toBeLessThanOrEqual(6);
    expect(Math.abs(b - rgb[2])).toBeLessThanOrEqual(6);
  });

  it('clamps values outside 0..1', () => {
    expect(colorAt(INFERNO, -3)).toEqual(colorAt(INFERNO, 0));
    expect(colorAt(INFERNO, 7)).toEqual(colorAt(INFERNO, 1));
  });
});
