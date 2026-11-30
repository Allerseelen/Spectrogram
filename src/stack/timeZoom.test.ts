import { describe, expect, it } from 'vitest';
import {
  MIN_VIEW_S,
  TimeZoom,
  WHEEL_LINES,
  WHEEL_PIXELS,
  regionView,
  scrollPosition,
  viewAtScroll,
  wheelZoomFactor,
  zoomAround,
} from './timeZoom';

describe('zooming around a time (Ctrl + scroll wheel centered on the cursor)', () => {
  it('halves the view and keeps the time under the cursor where it was', () => {
    // 10 s Time Span, cursor at 2 s (a fifth of the way across).
    expect(zoomAround({ startS: 0, endS: 10 }, 2, 2, 10)).toEqual({ startS: 1, endS: 6 });
  });
});

describe('the view stays inside the Time Span', () => {
  it('zooming out never shows time before 0 or after the Time Span', () => {
    expect(zoomAround({ startS: 0.5, endS: 2.5 }, 0.5, 1, 10)).toEqual({ startS: 0, endS: 4 });
    expect(zoomAround({ startS: 8, endS: 10 }, 0.5, 9, 10)).toEqual({ startS: 6, endS: 10 });
  });

  it('the Time Span is the fully zoomed-out view', () => {
    expect(zoomAround({ startS: 2, endS: 8 }, 0.25, 5, 10)).toEqual({ startS: 0, endS: 10 });
  });

  it('stops zooming in at 50 ms across', () => {
    expect(MIN_VIEW_S).toBe(0.05);
    const view = zoomAround({ startS: 1, endS: 1.08 }, 4, 1.04, 10);
    expect(view.endS - view.startS).toBeCloseTo(0.05, 12);
    expect((view.startS + view.endS) / 2).toBeCloseTo(1.04, 12);
  });
});

describe('Zoom to Region', () => {
  it('fills the view with the Region', () => {
    expect(regionView({ startS: 1.2, endS: 1.7 }, 10)).toEqual({ startS: 1.2, endS: 1.7 });
  });

  it('widens a Region shorter than 50 ms around its middle', () => {
    const view = regionView({ startS: 2, endS: 2.01 }, 10);
    expect(view.startS).toBeCloseTo(1.98, 12);
    expect(view.endS).toBeCloseTo(2.03, 12);
  });

  it('shows only the part of a Region inside the Time Span', () => {
    // e.g. a Recording longer than a Time Span later fitted shorter.
    expect(regionView({ startS: 8, endS: 14 }, 10)).toEqual({ startS: 8, endS: 10 });
  });
});

describe('one shared scrollbar pans the view', () => {
  it('is as long as the whole Time Span at the zoomed scale, scrolled to the view start', () => {
    // 2 s of a 10 s Time Span on an 800 px scrollbar: 4000 px of content, 2.5 s in.
    expect(scrollPosition({ startS: 2.5, endS: 4.5 }, 10, 800)).toEqual({ contentPx: 4000, scrollLeftPx: 1000 });
  });

  it('has nothing to scroll when fully zoomed out', () => {
    expect(scrollPosition({ startS: 0, endS: 10 }, 10, 800)).toEqual({ contentPx: 800, scrollLeftPx: 0 });
  });

  it('scrolling moves the view and keeps its width', () => {
    expect(viewAtScroll({ startS: 2.5, endS: 4.5 }, 3000, 4000, 10)).toEqual({ startS: 7.5, endS: 9.5 });
  });

  it('scrolling never moves the view past the end of the Time Span', () => {
    expect(viewAtScroll({ startS: 2.5, endS: 4.5 }, 3500, 4000, 10)).toEqual({ startS: 8, endS: 10 });
  });
});

describe('Ctrl + scroll wheel zoom factor', () => {
  // Browsers report one wheel notch as 100 px (Chrome, Edge) or 3 lines (Firefox).
  it('wheel up zooms in: three notches double the zoom', () => {
    expect(wheelZoomFactor(-100, WHEEL_PIXELS) ** 3).toBeCloseTo(2, 12);
  });

  it('wheel down zooms back out by the same amount', () => {
    expect(wheelZoomFactor(-100, WHEEL_PIXELS) * wheelZoomFactor(100, WHEEL_PIXELS)).toBeCloseTo(1, 12);
  });

  it('a notch reported in lines zooms as much as one reported in pixels', () => {
    expect(wheelZoomFactor(-3, WHEEL_LINES)).toBeCloseTo(wheelZoomFactor(-100, WHEEL_PIXELS), 12);
  });
});

describe('TimeZoom: the one view every Track shows', () => {
  it('starts fully zoomed out to the Time Span', () => {
    const zoom = new TimeZoom(10);
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });
    expect(zoom.isZoomed).toBe(false);
  });

  it('+ zooms in 2x around the middle of the view, - zooms back out', () => {
    const zoom = new TimeZoom(10);
    zoom.zoomIn();
    expect(zoom.view).toEqual({ startS: 2.5, endS: 7.5 });
    expect(zoom.isZoomed).toBe(true);
    zoom.zoomOut();
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });
  });

  it('says when + and - can do anything', () => {
    const zoom = new TimeZoom(10);
    expect([zoom.canZoomIn, zoom.canZoomOut]).toEqual([true, false]);
    zoom.zoomToRegion({ startS: 1, endS: 1.05 });
    expect([zoom.canZoomIn, zoom.canZoomOut]).toEqual([false, true]);
  });

  it('Zoom to Region, Ctrl + wheel at a time, and Zoom out to Time Span', () => {
    const zoom = new TimeZoom(10);
    zoom.zoomToRegion({ startS: 1.2, endS: 1.7 });
    expect(zoom.view).toEqual({ startS: 1.2, endS: 1.7 });
    zoom.zoomAt(0.5, 1.2);
    expect(zoom.view.startS).toBeCloseTo(1.2, 12);
    expect(zoom.view.endS).toBeCloseTo(2.2, 12);
    zoom.reset();
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });
  });

  it('pans to a view of the same width, inside the Time Span', () => {
    const zoom = new TimeZoom(10);
    zoom.zoomToRegion({ startS: 1, endS: 3 });
    zoom.show({ startS: 9, endS: 11 });
    expect(zoom.view).toEqual({ startS: 8, endS: 10 });
  });

  it('a new Time Span keeps a zoomed-out view fully zoomed out', () => {
    const zoom = new TimeZoom(10);
    zoom.setTimeSpan(30);
    expect(zoom.view).toEqual({ startS: 0, endS: 30 });
    expect(zoom.timeSpanS).toBe(30);
  });

  it('a new Time Span keeps a zoomed-in view where it fits, and pulls it inside where not', () => {
    const zoom = new TimeZoom(30);
    zoom.zoomToRegion({ startS: 2, endS: 4 });
    zoom.setTimeSpan(10);
    expect(zoom.view).toEqual({ startS: 2, endS: 4 });
    zoom.zoomToRegion({ startS: 8, endS: 10 });
    zoom.setTimeSpan(5);
    expect(zoom.view).toEqual({ startS: 3, endS: 5 });
    zoom.setTimeSpan(1.5);
    expect(zoom.view).toEqual({ startS: 0, endS: 1.5 });
  });

  it('tells subscribers about real changes only', () => {
    const zoom = new TimeZoom(10);
    const views: unknown[] = [];
    const unsubscribe = zoom.subscribe((view) => views.push(view));
    zoom.zoomOut(); // already fully zoomed out
    zoom.reset();
    zoom.zoomIn();
    zoom.show({ ...zoom.view });
    unsubscribe();
    zoom.reset();
    expect(views).toEqual([{ startS: 2.5, endS: 7.5 }]);
  });
});

describe('zoom while recording', () => {
  it('stays on the whole Time Span: zooming and panning do nothing and the controls show disabled', () => {
    const zoom = new TimeZoom(10);
    zoom.zoomIn();
    zoom.setLocked(true);

    expect(zoom.view).toEqual({ startS: 0, endS: 10 });
    expect(zoom.canZoomIn).toBe(false);
    expect(zoom.canZoomOut).toBe(false);
    zoom.zoomIn();
    zoom.zoomAt(4, 2);
    zoom.zoomToRegion({ startS: 1, endS: 2 });
    zoom.show({ startS: 1, endS: 3 });
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });

    zoom.setTimeSpan(30);
    expect(zoom.view).toEqual({ startS: 0, endS: 30 });

    zoom.setLocked(false);
    expect(zoom.canZoomIn).toBe(true);
    zoom.zoomIn();
    expect(zoom.view).toEqual({ startS: 7.5, endS: 22.5 });
  });
});

describe('while a Track records', () => {
  it('shows the whole Time Span until the Recording outgrows it, then the newest Time Span seconds', () => {
    const zoom = new TimeZoom(10);
    zoom.setLocked(true);
    const seen: { startS: number; endS: number }[] = [];
    zoom.subscribe((view) => seen.push(view));

    zoom.followRecording(4);
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });

    zoom.followRecording(12.5);
    expect(zoom.view).toEqual({ startS: 2.5, endS: 12.5 });
    expect(seen).toEqual([{ startS: 2.5, endS: 12.5 }]);
  });

  it('keeps the zoom buttons off while the view follows the recording', () => {
    const zoom = new TimeZoom(10);
    zoom.setLocked(true);
    zoom.followRecording(12.5);
    expect(zoom.isZoomed).toBe(false);
    expect(zoom.canZoomIn).toBe(false);
    expect(zoom.canZoomOut).toBe(false);
  });

  it('returns to the whole Time Span when recording stops, then follows a widened Time Span', () => {
    const zoom = new TimeZoom(10);
    zoom.setLocked(true);
    zoom.followRecording(12.5);

    zoom.setLocked(false);
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });

    zoom.setTimeSpan(12.5);
    expect(zoom.view).toEqual({ startS: 0, endS: 12.5 });
  });

  it('ignores recording progress when not recording', () => {
    const zoom = new TimeZoom(10);
    zoom.followRecording(12.5);
    expect(zoom.view).toEqual({ startS: 0, endS: 10 });
  });
});
