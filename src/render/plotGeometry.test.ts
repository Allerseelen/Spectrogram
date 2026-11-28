import { describe, expect, it } from 'vitest';
import { timeToX, xToTime } from './plotGeometry';

// A 10 s view drawn 500 px wide, starting 100 px from the canvas edge: 50 px per second.
const VIEW = { startS: 0, endS: 10 };
const PLOT = { x: 100, w: 500 };

describe('time <-> x on a Spectrogram', () => {
  it('maps the plot edges to the ends of the view', () => {
    expect(xToTime(100, VIEW, PLOT)).toBe(0);
    expect(xToTime(600, VIEW, PLOT)).toBe(10);
    expect(xToTime(225, VIEW, PLOT)).toBe(2.5);
    expect(timeToX(2.5, VIEW, PLOT)).toBe(225);
  });

  it('follows a zoomed view', () => {
    const zoomed = { startS: 2, endS: 4 };
    expect(xToTime(350, zoomed, PLOT)).toBe(3);
    expect(timeToX(3, zoomed, PLOT)).toBe(350);
  });

  it('clamps pointer positions outside the plot to the view', () => {
    expect(xToTime(40, VIEW, PLOT)).toBe(0);
    expect(xToTime(700, VIEW, PLOT)).toBe(10);
  });
});
