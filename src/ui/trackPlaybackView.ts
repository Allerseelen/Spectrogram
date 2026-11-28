import { resolveGesture, timeToX, xToTime, type TimeView } from '../playback/pointerGesture';
import type { Region } from '../playback/region';
import type { TrackPlayback } from '../playback/trackPlayback';
import { plotRect, type PlotRect } from './plotLayout';

/** What the playback view needs from the Track it sits on. */
export interface PlaybackHost {
  readonly element: HTMLElement;
  /** Positioned box around the Spectrogram canvas; the overlay is laid over it. */
  readonly plotArea: HTMLElement;
  timeView(): TimeView;
}

/**
 * Play / Pause / Stop buttons for one Track, plus an overlay on its
 * Spectrogram that draws the playhead and Region and turns clicks and drags
 * into seeks and Regions (SPEC §6).
 */
export class TrackPlaybackView {
  readonly controls: HTMLElement;
  private readonly playback: TrackPlayback;
  private readonly host: PlaybackHost;
  private readonly overlay: HTMLCanvasElement;
  private readonly playButton: HTMLButtonElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly stopButton: HTMLButtonElement;
  /** Pointer x where a press started, while the pointer is down on the plot. */
  private dragFromX: number | null = null;
  private dragToX = 0;
  private frame = 0;

  constructor(playback: TrackPlayback, host: PlaybackHost) {
    this.playback = playback;
    this.host = host;

    this.controls = document.createElement('div');
    this.controls.className = 'transport';
    this.playButton = this.button('Play', () => playback.play());
    this.pauseButton = this.button('Pause', () => playback.pause());
    this.stopButton = this.button('Stop', () => playback.stop());
    this.controls.append(this.playButton, this.pauseButton, this.stopButton);
    host.plotArea.before(this.controls);

    this.overlay = document.createElement('canvas');
    this.overlay.className = 'track-overlay';
    host.plotArea.append(this.overlay);
    this.overlay.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.overlay.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.overlay.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.overlay.addEventListener('pointercancel', () => this.cancelDrag());
    new ResizeObserver(() => this.draw()).observe(this.overlay);

    playback.onChange(() => this.refresh());
    this.refresh();
  }

  /** Update buttons and redraw; keeps animating while playing. */
  refresh(): void {
    const state = this.playback.state;
    const hasAudio = this.playback.durationS > 0;
    this.playButton.disabled = !hasAudio || state === 'playing';
    this.pauseButton.disabled = state !== 'playing';
    this.stopButton.disabled = state === 'stopped' && this.playback.position() === 0;
    this.draw();
    if (state === 'playing' && this.frame === 0) this.animate();
  }

  private animate(): void {
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
      if (this.playback.state === 'playing') this.animate();
    });
  }

  private button(label: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  private plot(): PlotRect {
    return plotRect(this.overlay.clientWidth, this.overlay.clientHeight);
  }

  private span(plot: PlotRect) {
    return { x: plot.x, width: plot.w };
  }

  private localX(e: PointerEvent): number {
    return e.clientX - this.overlay.getBoundingClientRect().left;
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 || this.playback.durationS === 0) return;
    const plot = this.plot();
    const x = this.localX(e);
    const y = e.clientY - this.overlay.getBoundingClientRect().top;
    if (x < plot.x || x > plot.x + plot.w || y < plot.y || y > plot.y + plot.h) return;
    this.overlay.setPointerCapture(e.pointerId);
    this.dragFromX = x;
    this.dragToX = x;
    e.preventDefault();
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.dragFromX === null) return;
    this.dragToX = this.localX(e);
    this.draw();
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.dragFromX === null) return;
    const fromX = this.dragFromX;
    this.dragFromX = null;
    const gesture = resolveGesture(fromX, this.localX(e), this.host.timeView(), this.span(this.plot()), this.playback.durationS);
    if (gesture.kind === 'region') {
      this.playback.setRegion(gesture.region);
    } else {
      this.playback.setRegion(null);
      this.playback.seek(gesture.timeS);
    }
  }

  private cancelDrag(): void {
    this.dragFromX = null;
    this.draw();
  }

  /** The Region being dragged out, or the selected one. */
  private shownRegion(plot: PlotRect): Region | null {
    if (this.dragFromX === null) return this.playback.region;
    const view = this.host.timeView();
    const a = Math.min(this.playback.durationS, xToTime(this.dragFromX, view, this.span(plot)));
    const b = Math.min(this.playback.durationS, xToTime(this.dragToX, view, this.span(plot)));
    return a === b ? null : { startS: Math.min(a, b), endS: Math.max(a, b) };
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const cssW = this.overlay.clientWidth;
    const cssH = this.overlay.clientHeight;
    if (cssW === 0 || cssH === 0) return;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (this.overlay.width !== w || this.overlay.height !== h) {
      this.overlay.width = w;
      this.overlay.height = h;
    }
    const ctx = this.overlay.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (this.playback.durationS === 0) return;

    const plot = this.plot();
    const view = this.host.timeView();
    const span = this.span(plot);
    const style = getComputedStyle(this.host.element);
    const color = style.getPropertyValue('--playhead').trim() || '#00e5ff';

    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();

    const region = this.shownRegion(plot);
    if (region) {
      // Dim everything outside the Region, then mark its edges.
      const x0 = timeToX(region.startS, view, span);
      const x1 = timeToX(region.endS, view, span);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(plot.x, plot.y, x0 - plot.x, plot.h);
      ctx.fillRect(x1, plot.y, plot.x + plot.w - x1, plot.h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      for (const x of [x0, x1]) {
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, plot.y);
        ctx.lineTo(Math.round(x) + 0.5, plot.y + plot.h);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    const x = timeToX(this.playback.position(), view, span);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.round(x), plot.y);
    ctx.lineTo(Math.round(x), plot.y + plot.h);
    ctx.stroke();
    ctx.restore();
  }
}
