/** The stretch of time shown across a Spectrogram (the Time Span, or less when zoomed). */
export interface TimeView {
  readonly startS: number;
  readonly endS: number;
}

/** Where a Spectrogram plot sits on its canvas, in CSS pixels from the top-left corner. */
export interface PlotRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** How far across `view` time `timeS` lies: 0 at its start, 1 at its end (not clamped). */
export function timeToUnit(timeS: number, view: TimeView): number {
  return (timeS - view.startS) / (view.endS - view.startS);
}

/** Pixel x of time `timeS` on a plot showing `view` (not clamped). */
export function timeToX(timeS: number, view: TimeView, plot: Pick<PlotRect, 'x' | 'w'>): number {
  return plot.x + timeToUnit(timeS, view) * plot.w;
}

/** Time at pixel `x` on a plot showing `view`, clamped to the view. */
export function xToTime(x: number, view: TimeView, plot: Pick<PlotRect, 'x' | 'w'>): number {
  const unit = Math.min(1, Math.max(0, (x - plot.x) / plot.w));
  return view.startS + unit * (view.endS - view.startS);
}
