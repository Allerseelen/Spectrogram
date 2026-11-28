import type { Spectrogram } from '../dsp/spectrogram';
import { timeToX, type TimeView } from '../playback/pointerGesture';
import type { FrequencyAxis } from '../render/frequencyAxis';
import { formatReadout, readoutAt, type Readout } from '../render/readout';
import { plotRect, type PlotRect } from './plotLayout';

/** What the hover view needs from the Track it sits on. */
export interface HoverHost {
  /** Positioned box around the Spectrogram canvas; pointer events are read here. */
  readonly plotArea: HTMLElement;
  timeView(): TimeView;
  readonly currentSpectrogram: Spectrogram | null;
  frequencyAxis(): FrequencyAxis;
}

const FONT_PX = 13;
const LINE_PX = 17;
const PAD_PX = 6;
const CURSOR_GAP_PX = 12;

/**
 * Measurement readout for one Track (SPEC §7): while the pointer is over the
 * Spectrogram it shows time, frequency and level beside the cursor, with a
 * horizontal line at the cursor's frequency. The vertical crosshair line at
 * the cursor's time is set from outside (`setCrosshair`) so it can be drawn
 * on every Track at once.
 *
 * Draws on its own canvas with pointer-events off, so the playback overlay
 * underneath keeps its clicks and drags.
 */
export class TrackHoverView {
  private readonly host: HoverHost;
  private readonly canvas: HTMLCanvasElement;
  /** Pointer position in CSS pixels from the canvas's top-left, while over this Track's plot area. */
  private pointer: { x: number; y: number } | null = null;
  private crosshairS: number | null = null;

  /** `onHover` gets the time under the pointer, or null when it leaves this Spectrogram. */
  constructor(host: HoverHost, private readonly onHover: (timeS: number | null) => void) {
    this.host = host;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'track-hover';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.plotArea.append(this.canvas);
    host.plotArea.addEventListener('pointermove', (e) => {
      const box = this.canvas.getBoundingClientRect();
      this.pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
      this.onHover(this.readout()?.timeS ?? null);
      this.draw();
    });
    host.plotArea.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.onHover(null);
      this.draw();
    });
    new ResizeObserver(() => this.draw()).observe(this.canvas);
  }

  /** Show the crosshair line at `timeS` (null hides it). */
  setCrosshair(timeS: number | null): void {
    if (timeS === this.crosshairS) return;
    this.crosshairS = timeS;
    this.draw();
  }

  /** Redraw after the Spectrogram or the settings changed under a still pointer. */
  refresh(): void {
    this.draw();
  }

  private plot(): PlotRect {
    return plotRect(this.canvas.clientWidth, this.canvas.clientHeight);
  }

  private readout(): Readout | null {
    if (!this.pointer) return null;
    const plot = this.plot();
    const view = this.host.timeView();
    return readoutAt(
      this.host.currentSpectrogram,
      { width: plot.w, height: plot.h, startS: view.startS, endS: view.endS, frequencyAxis: this.host.frequencyAxis() },
      this.pointer.x - plot.x,
      this.pointer.y - plot.y,
    );
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const cssW = this.canvas.clientWidth;
    const cssH = this.canvas.clientHeight;
    if (cssW === 0 || cssH === 0) return;
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const plot = this.plot();
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();

    if (this.crosshairS !== null) {
      const x = Math.round(timeToX(this.crosshairS, this.host.timeView(), { x: plot.x, width: plot.w })) + 0.5;
      line(ctx, x, plot.y, x, plot.y + plot.h);
    }

    const readout = this.readout();
    if (readout && this.pointer) {
      const y = Math.round(this.pointer.y) + 0.5;
      line(ctx, plot.x, y, plot.x + plot.w, y);
      this.drawLabel(ctx, plot, formatReadout(readout));
    }
    ctx.restore();
  }

  /** The readout text in a dark box beside the cursor, flipped to stay inside the plot. */
  private drawLabel(ctx: CanvasRenderingContext2D, plot: PlotRect, lines: string[]): void {
    const { x: px, y: py } = this.pointer!;
    ctx.font = `${FONT_PX}px system-ui, sans-serif`;
    const boxW = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 2 * PAD_PX;
    const boxH = lines.length * LINE_PX + 2 * PAD_PX - (LINE_PX - FONT_PX);
    let x = px + CURSOR_GAP_PX;
    if (x + boxW > plot.x + plot.w) x = px - CURSOR_GAP_PX - boxW;
    let y = py + CURSOR_GAP_PX;
    if (y + boxH > plot.y + plot.h) y = py - CURSOR_GAP_PX - boxH;
    x = Math.max(plot.x, x);
    y = Math.max(plot.y, y);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(x, y, boxW, boxH);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((text, i) => ctx.fillText(text, x + PAD_PX, y + PAD_PX + i * LINE_PX));
  }
}

/** A thin white line with a dark edge, visible on both Inferno and Grayscale. */
function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.stroke();
}
