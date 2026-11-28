import { describe, expect, it } from 'vitest';
import type { PitchTrack } from '../modulation/pitch';
import { f0ContourPaths } from './f0Contour';
import type { FrequencyAxis } from './frequencyAxis';
import { frequencyTicks } from './frequencyAxis';

/** A pitch track with frames every 10 ms starting at 5 ms; 0 = unvoiced. */
function pitch(f0: number[]): PitchTrack {
  return {
    timeStep: 0.01,
    times: Float64Array.from(f0, (_, i) => 0.005 + i * 0.01),
    f0: Float64Array.from(f0),
  };
}

const PLOT = { x: 0, y: 0, w: 1000, h: 500 };
const VIEW = { startS: 0, endS: 1 };
const AXIS: FrequencyAxis = { scale: 'linear', minHz: 0, maxHz: 5000 };

describe('f0ContourPaths', () => {
  it('draws one line per voiced run and nothing on unvoiced frames', () => {
    const paths = f0ContourPaths(pitch([0, 200, 200, 0, 0, 100, 100, 100, 0]), PLOT, VIEW, AXIS);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toHaveLength(2);
    expect(paths[1]).toHaveLength(3);
  });

  it('places F0 on a linear axis: 200 Hz on 0-5000 Hz sits 4% up the plot', () => {
    const [[point]] = f0ContourPaths(pitch([200]), PLOT, VIEW, AXIS);
    expect(point.y).toBeCloseTo(480, 6);
  });

  it('places F0 on a log axis: 316 Hz is halfway up 100-1000 Hz', () => {
    const axis = { scale: 'log', minHz: 100, maxHz: 1000 } as const;
    const [[point]] = f0ContourPaths(pitch([Math.sqrt(100 * 1000)]), PLOT, VIEW, axis);
    expect(point.y).toBeCloseTo(250, 6);
  });

  it.each(['linear', 'log', 'bark', 'mel'] as const)('puts F0 at a %s axis tick level with that tick', (scale) => {
    const axis = { scale, minHz: 50, maxHz: 8000 };
    for (const tick of frequencyTicks(axis, PLOT.h)) {
      const [[point]] = f0ContourPaths(pitch([tick.value]), PLOT, VIEW, axis);
      expect(point.y).toBeCloseTo(PLOT.h * (1 - tick.unit), 6); // where TrackView draws the tick
    }
  });

  it('places each frame at its time across the shown Time Span', () => {
    const [run] = f0ContourPaths(pitch([150, 150, 150]), PLOT, { startS: 0, endS: 0.1 }, AXIS);
    expect(run.map((p) => p.x)).toEqual([50, 150, 250].map((x) => expect.closeTo(x, 6)));
  });

  it('follows the zoomed view: frames map into it, frames far outside it are left out', () => {
    // 100 voiced frames, 5 ms to 995 ms; the view shows 0.4-0.5 s.
    const [run] = f0ContourPaths(pitch(Array(100).fill(120)), PLOT, { startS: 0.4, endS: 0.5 }, AXIS);
    // One frame either side of the view is kept so the line reaches the plot edges.
    expect(run.map((p) => p.x)).toEqual(
      [-50, 50, 150, 250, 350, 450, 550, 650, 750, 850, 950, 1050].map((x) => expect.closeTo(x, 6)),
    );
  });

  it('keeps a voiced run that runs past both edges of the zoomed view as one line', () => {
    const paths = f0ContourPaths(pitch([0, 200, 200, 200, 200, 200, 0]), PLOT, { startS: 0.02, endS: 0.04 }, AXIS);
    expect(paths).toHaveLength(1);
  });

  it('gives nothing for a fully unvoiced Recording', () => {
    expect(f0ContourPaths(pitch([0, 0, 0, 0]), PLOT, VIEW, AXIS)).toEqual([]);
  });
});
