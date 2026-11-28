import { clampRegion, type Region } from './region';

/** The stretch of time shown across a Spectrogram (the Time Span, or less when zoomed). */
export interface TimeView {
  readonly startS: number;
  readonly endS: number;
}

/** Where the plot sits horizontally, in CSS pixels from the canvas's left edge. */
export interface PlotSpan {
  readonly x: number;
  readonly width: number;
}

/** A press and release closer than this (CSS px) is a click, not a drag. */
export const CLICK_TOLERANCE_PX = 4;

export type Gesture =
  | { readonly kind: 'seek'; readonly timeS: number }
  | { readonly kind: 'region'; readonly region: Region };

/** Time at pixel `x`, clamped to the view. */
export function xToTime(x: number, view: TimeView, plot: PlotSpan): number {
  const unit = Math.min(1, Math.max(0, (x - plot.x) / plot.width));
  return view.startS + unit * (view.endS - view.startS);
}

/** Pixel x of time `timeS` (not clamped). */
export function timeToX(timeS: number, view: TimeView, plot: PlotSpan): number {
  return plot.x + ((timeS - view.startS) / (view.endS - view.startS)) * plot.width;
}

/**
 * What a press at `downX` and release at `upX` on a Spectrogram means: a
 * click moves the playhead, a drag selects a Region. Both are limited to a
 * Recording of `durationS`.
 */
export function resolveGesture(downX: number, upX: number, view: TimeView, plot: PlotSpan, durationS: number): Gesture {
  const downS = Math.min(durationS, xToTime(downX, view, plot));
  if (Math.abs(upX - downX) >= CLICK_TOLERANCE_PX) {
    const region = clampRegion({ startS: downS, endS: xToTime(upX, view, plot) }, durationS);
    if (region) return { kind: 'region', region };
  }
  return { kind: 'seek', timeS: downS };
}
