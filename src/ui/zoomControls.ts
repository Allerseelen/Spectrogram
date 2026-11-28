import { xToTime } from '../playback/pointerGesture';
import type { Region } from '../playback/region';
import { scrollPosition, viewAtScroll, wheelZoomFactor, type TimeZoom } from '../stack/timeZoom';
import { PLOT_MARGIN, plotRect } from './plotLayout';

/** What the zoom controls need from the Stack view. */
export interface ZoomHost {
  readonly zoom: TimeZoom;
  /** The Region that Zoom to Region fills the view with (the Selected Track's). */
  selectedRegion(): Region | null;
  onRegionChange(listener: () => void): () => void;
}

/** `.track` border + padding in styles.css: how far a Track's canvas sits in from the Stack's edge. */
const TRACK_INSET_PX = 10;

/**
 * Stack header controls for SPEC §4: + / −, Zoom to Region (the Selected
 * Track's Region) and Zoom out to Time Span. They are disabled while a
 * Track records, when the zoom is locked on the whole Time Span.
 */
export function createZoomControls(host: ZoomHost): HTMLElement {
  const { zoom } = host;
  const group = document.createElement('div');
  group.className = 'zoom-controls';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Time zoom');

  const zoomIn = button('+', 'Zoom in', () => zoom.zoomIn());
  const zoomOut = button('−', 'Zoom out', () => zoom.zoomOut());
  const toRegion = button('Zoom to Region', null, () => {
    const region = host.selectedRegion();
    if (region) zoom.zoomToRegion(region);
  });
  const reset = button('Zoom out to Time Span', null, () => zoom.reset());
  group.append(zoomIn, zoomOut, toRegion, reset);

  function show(): void {
    zoomIn.disabled = !zoom.canZoomIn;
    zoomOut.disabled = !zoom.canZoomOut;
    reset.disabled = !zoom.isZoomed;
    toRegion.disabled = zoom.isLocked || host.selectedRegion() === null;
  }
  zoom.subscribe(show);
  host.onRegionChange(show);
  show();
  return group;
}

function button(text: string, label: string | null, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'zoom-button';
  b.textContent = text;
  if (label) {
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  b.addEventListener('click', onClick);
  return b;
}

/**
 * Ctrl + scroll wheel over any Spectrogram in `stackElement` zooms every
 * Track, keeping the time under the cursor in place. Elsewhere the browser
 * keeps Ctrl + wheel for page zoom.
 */
export function attachWheelZoom(stackElement: HTMLElement, zoom: TimeZoom): void {
  stackElement.addEventListener('wheel', (e) => {
    if (!e.ctrlKey || e.deltaY === 0 || zoom.isLocked) return;
    const plotArea = (e.target as Element | null)?.closest?.('.track-plot');
    if (!(plotArea instanceof HTMLElement)) return;
    e.preventDefault();
    const plot = plotRect(plotArea.clientWidth, plotArea.clientHeight);
    const x = e.clientX - plotArea.getBoundingClientRect().left;
    const anchorS = xToTime(x, zoom.view, { x: plot.x, width: plot.w });
    zoom.zoomAt(wheelZoomFactor(e.deltaY, e.deltaMode), anchorS);
  }, { passive: false });
}

/**
 * The one horizontal scrollbar shared by all Tracks (SPEC §4): shown only
 * when zoomed in, lined up under the Spectrograms and kept at the bottom of
 * the window while the page scrolls. Dragging it pans every Track.
 */
export function createZoomScrollbar(zoom: TimeZoom): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'zoom-scrollbar';
  bar.setAttribute('aria-label', 'Pan the zoomed time axis');
  bar.style.marginLeft = `${TRACK_INSET_PX + PLOT_MARGIN.left}px`;
  bar.style.marginRight = `${TRACK_INSET_PX + PLOT_MARGIN.right}px`;
  const content = document.createElement('div');
  content.className = 'zoom-scrollbar-content';
  bar.append(content);

  // scrollLeft we set ourselves; the scroll event it causes must not move the view.
  let setLeft = -1;
  let contentPx = 0;

  function sync(): void {
    bar.hidden = !zoom.isZoomed;
    if (bar.hidden || bar.clientWidth === 0) return;
    const position = scrollPosition(zoom.view, zoom.timeSpanS, bar.clientWidth);
    contentPx = position.contentPx;
    content.style.width = `${contentPx}px`;
    bar.scrollLeft = position.scrollLeftPx;
    setLeft = bar.scrollLeft;
  }

  bar.addEventListener('scroll', () => {
    if (Math.abs(bar.scrollLeft - setLeft) < 1 || contentPx === 0) return;
    setLeft = bar.scrollLeft;
    zoom.show(viewAtScroll(zoom.view, bar.scrollLeft, contentPx, zoom.timeSpanS));
  });
  zoom.subscribe(sync);
  new ResizeObserver(sync).observe(bar);
  sync();
  return bar;
}
