import type { TimeView } from '../render/plotGeometry';
import type { Region } from '../playback/region';

/** The narrowest view: 50 ms across (a few glottal pulses). */
export const MIN_VIEW_S = 0.05;

/** The fully zoomed-out view: the whole Time Span. */
export function fullView(spanS: number): TimeView {
  return { startS: 0, endS: spanS };
}

/**
 * Fit a view inside the Time Span: at least MIN_VIEW_S wide (keeping its
 * centre), at most the Time Span, and shifted rather than cut at the ends.
 */
export function clampView(view: TimeView, spanS: number): TimeView {
  const width = Math.min(spanS, Math.max(MIN_VIEW_S, view.endS - view.startS));
  if (width >= spanS) return fullView(spanS);
  const centre = (view.startS + view.endS) / 2;
  const startS = Math.min(spanS - width, Math.max(0, centre - width / 2));
  return { startS, endS: startS + width };
}

/** How much each + / - press zooms. */
export const ZOOM_STEP = 2;

/**
 * The stretch of the Time Span that every Track shows (SPEC §4). Zoom is
 * time-only and Stack-wide, so there is one of these per Stack. It is view
 * state, not a Stack setting: it never re-analyzes. While a Track records
 * it is locked: zooming is off, and the view shows the whole Time Span
 * until the Recording outgrows it, then scrolls to show the newest Time
 * Span seconds (SPEC §2).
 */
export class TimeZoom {
  private spanS: number;
  private current: TimeView;
  private locked = false;
  private readonly listeners = new Set<(view: TimeView) => void>();

  constructor(timeSpanS: number) {
    this.spanS = timeSpanS;
    this.current = fullView(timeSpanS);
  }

  /** The time shown across every Spectrogram. */
  get view(): TimeView {
    return this.current;
  }

  /** The Time Span the view stays inside (the fully zoomed-out view). */
  get timeSpanS(): number {
    return this.spanS;
  }

  get isZoomed(): boolean {
    return !this.locked && (this.current.startS > 0 || this.current.endS < this.spanS);
  }

  get canZoomIn(): boolean {
    return !this.locked && this.current.endS - this.current.startS > MIN_VIEW_S + 1e-9;
  }

  /** True while a Track records: zooming is off and the view follows the recording. */
  get isLocked(): boolean {
    return this.locked;
  }

  get canZoomOut(): boolean {
    return !this.locked && this.isZoomed;
  }

  /**
   * Lock (while recording) or unlock zooming. Both zoom out to the Time
   * Span; while locked, zooming and panning are ignored. Listeners hear
   * every lock change, so controls can enable or disable themselves.
   */
  setLocked(locked: boolean): void {
    if (locked === this.locked) return;
    this.locked = locked;
    this.current = fullView(this.spanS);
    this.notify();
  }

  /**
   * While recording: the Recording is now `elapsedS` long. Once that is
   * past the Time Span, show the newest Time Span seconds. Ignored when not
   * recording.
   */
  followRecording(elapsedS: number): void {
    if (!this.locked) return;
    const endS = Math.max(this.spanS, elapsedS);
    this.apply({ startS: endS - this.spanS, endS });
  }

  /** + button: zoom in around the middle of the view. */
  zoomIn(): void {
    this.zoomAt(ZOOM_STEP, (this.current.startS + this.current.endS) / 2);
  }

  /** − button: zoom out around the middle of the view. */
  zoomOut(): void {
    this.zoomAt(1 / ZOOM_STEP, (this.current.startS + this.current.endS) / 2);
  }

  /** Zoom by `factor` keeping `anchorS` (the time under the cursor) in place. */
  zoomAt(factor: number, anchorS: number): void {
    this.set(zoomAround(this.current, factor, anchorS, this.spanS));
  }

  zoomToRegion(region: Region): void {
    this.set(regionView(region, this.spanS));
  }

  /** Zoom out to Time Span. */
  reset(): void {
    this.set(fullView(this.spanS));
  }

  /** Show `view` (e.g. after the shared scrollbar moved), kept inside the Time Span. */
  show(view: TimeView): void {
    this.set(clampView(view, this.spanS));
  }

  /** Follow a Time Span change: stay fully zoomed out, or keep the view inside it. */
  setTimeSpan(timeSpanS: number): void {
    if (timeSpanS === this.spanS) return;
    const wasZoomed = this.isZoomed;
    this.spanS = timeSpanS;
    if (this.locked) this.apply(fullView(timeSpanS));
    else this.set(wasZoomed ? clampView(this.current, timeSpanS) : fullView(timeSpanS));
  }

  subscribe(listener: (view: TimeView) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(view: TimeView): void {
    if (this.locked) return; // the view follows the recording instead
    this.apply(view);
  }

  private apply(view: TimeView): void {
    if (view.startS === this.current.startS && view.endS === this.current.endS) return;
    this.current = view;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this.current);
  }
}

/** `WheelEvent.deltaMode` values (DOM_DELTA_PIXEL / LINE / PAGE). */
export const WHEEL_PIXELS = 0;
export const WHEEL_LINES = 1;
export const WHEEL_PAGES = 2;

/** Wheel distance, in pixels, that doubles or halves the zoom (three notches). */
const PX_PER_DOUBLING = 300;
const PX_PER_LINE = 100 / 3;
const PX_PER_PAGE = 800;

/**
 * Zoom factor for a Ctrl + wheel event: > 1 (zoom in) for wheel up
 * (negative `deltaY`). Trackpad pinches arrive as small Ctrl + wheel deltas.
 */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const px = deltaY * (deltaMode === WHEEL_LINES ? PX_PER_LINE : deltaMode === WHEEL_PAGES ? PX_PER_PAGE : 1);
  return 2 ** (-px / PX_PER_DOUBLING);
}

/** Where a native horizontal scrollbar `viewportPx` wide stands for `view`. */
export interface ScrollPosition {
  /** Width of the scrolled content: the whole Time Span at the zoomed scale. */
  readonly contentPx: number;
  readonly scrollLeftPx: number;
}

/** The shared scrollbar's content width and position for a view. */
export function scrollPosition(view: TimeView, spanS: number, viewportPx: number): ScrollPosition {
  const pxPerS = viewportPx / (view.endS - view.startS);
  return { contentPx: spanS * pxPerS, scrollLeftPx: view.startS * pxPerS };
}

/** The view after the shared scrollbar moved to `scrollLeftPx`; same width as `view`. */
export function viewAtScroll(view: TimeView, scrollLeftPx: number, contentPx: number, spanS: number): TimeView {
  const startS = (scrollLeftPx / contentPx) * spanS;
  return clampView({ startS, endS: startS + (view.endS - view.startS) }, spanS);
}

/** Zoom to Region: the view the Region fills, within the Time Span. */
export function regionView(region: Region, spanS: number): TimeView {
  const startS = Math.max(0, Math.min(spanS, region.startS));
  const endS = Math.max(0, Math.min(spanS, region.endS));
  return clampView({ startS, endS }, spanS);
}

/**
 * Narrow (`factor` > 1) or widen (`factor` < 1) the view so that `anchorS`
 * stays at the same place across the Spectrogram, within the Time Span.
 */
export function zoomAround(view: TimeView, factor: number, anchorS: number, spanS: number): TimeView {
  const oldWidth = view.endS - view.startS;
  const width = Math.min(spanS, Math.max(MIN_VIEW_S, oldWidth / factor));
  const at = (anchorS - view.startS) / oldWidth;
  const startS = anchorS - at * width;
  return clampView({ startS, endS: startS + width }, spanS);
}
