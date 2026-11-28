import type { PitchTrack } from '../modulation/pitch';
import { frequencyToUnit, type FrequencyAxis } from './frequencyAxis';

/** The plot a contour is drawn into: its size in CSS px, the time it shows, and its frequency axis. */
export interface ContourPlot {
  readonly width: number;
  readonly height: number;
  readonly startS: number;
  readonly endS: number;
  readonly frequencyAxis: FrequencyAxis;
}

/** A point in plot-local CSS px (0, 0 = top-left of the plot); may lie outside the plot. */
export interface ContourPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * The F0 contour (SPEC §10) as plot-local polylines: one per run of voiced
 * frames, so nothing is drawn across unvoiced frames. Time follows the
 * shown (possibly zoomed) view and frequency the active axis scale. Frames
 * outside the view are skipped except the one just past each edge, so a
 * line runs to the plot border; the caller clips to the plot.
 */
export function f0ContourPaths(pitch: PitchTrack, plot: ContourPlot): ContourPoint[][] {
  const { width, height, startS, endS, frequencyAxis } = plot;
  const first = startS - pitch.timeStep;
  const last = endS + pitch.timeStep;
  const pxPerS = width / (endS - startS);
  const paths: ContourPoint[][] = [];
  let run: ContourPoint[] | null = null;
  for (let i = 0; i < pitch.f0.length; i++) {
    const hz = pitch.f0[i];
    const t = pitch.times[i];
    if (!(hz > 0) || t < first || t > last) {
      run = null;
      continue;
    }
    if (!run) paths.push((run = []));
    run.push({ x: (t - startS) * pxPerS, y: height * (1 - frequencyToUnit(frequencyAxis, hz)) });
  }
  return paths;
}
