import type { PitchTrack } from '../modulation/pitch';
import { frequencyToUnit, type FrequencyAxis } from './frequencyAxis';
import { timeToX, type PlotRect, type TimeView } from './plotGeometry';

/** A point in canvas CSS px; may lie outside the plot. */
export interface ContourPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * The F0 contour (SPEC §10) as polylines on `plot`: one per run of voiced
 * frames, so nothing is drawn across unvoiced frames. Time follows the
 * shown (possibly zoomed) `view` and frequency the active axis scale.
 * Frames outside the view are skipped except the one just past each edge,
 * so a line runs to the plot border; the caller clips to the plot.
 */
export function f0ContourPaths(pitch: PitchTrack, plot: PlotRect, view: TimeView, frequencyAxis: FrequencyAxis): ContourPoint[][] {
  const first = view.startS - pitch.timeStep;
  const last = view.endS + pitch.timeStep;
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
    run.push({ x: timeToX(t, view, plot), y: plot.y + plot.h * (1 - frequencyToUnit(frequencyAxis, hz)) });
  }
  return paths;
}
