import { xToTime, type PlotRect, type TimeView } from '../render/plotGeometry';
import { clampRegion, type Region } from './region';

/** A press and release closer than this (CSS px) is a click, not a drag. */
export const CLICK_TOLERANCE_PX = 4;

export type Gesture =
  | { readonly kind: 'seek'; readonly timeS: number }
  | { readonly kind: 'region'; readonly region: Region };

/**
 * What a press at `downX` and release at `upX` on a Spectrogram means: a
 * click moves the playhead, a drag selects a Region. Both are limited to a
 * Recording of `durationS`.
 */
export function resolveGesture(
  downX: number,
  upX: number,
  view: TimeView,
  plot: Pick<PlotRect, 'x' | 'w'>,
  durationS: number,
): Gesture {
  const downS = Math.min(durationS, xToTime(downX, view, plot));
  if (Math.abs(upX - downX) >= CLICK_TOLERANCE_PX) {
    const region = clampRegion({ startS: downS, endS: xToTime(upX, view, plot) }, durationS);
    if (region) return { kind: 'region', region };
  }
  return { kind: 'seek', timeS: downS };
}
