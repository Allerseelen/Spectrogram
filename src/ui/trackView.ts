import type { Spectrogram } from '../dsp/spectrogram';
import type { PitchTrack } from '../modulation/pitch';
import { f0ContourPaths } from '../render/f0Contour';
import { colorAt } from '../render/colormap';
import { frequencyAxisTitle, frequencyTicks, type FrequencyAxis } from '../render/frequencyAxis';
import { DYNAMIC_RANGE_DB, renderSpectrogramImage } from '../render/spectrogramImage';
import { TIME_AXIS_TITLE, timeTicks } from '../render/timeAxis';
import type { StackSettings } from '../stack/stackSettings';
import type { TimeView } from '../playback/pointerGesture';
import { plotRect, type PlotRect } from './plotLayout';

const FONT_PX = 15;

/**
 * One Track on screen: a canvas showing a Spectrogram with Hz and seconds
 * axes. Drawing only; recording and analysis happen elsewhere.
 */
export class TrackView {
  readonly element: HTMLElement;
  /** Holds the Track name; the Stack view puts its inline name editor here. */
  readonly nameElement: HTMLElement;
  /** Positioned box holding the Spectrogram canvas; overlays (playhead, Region) go here. */
  readonly plotArea: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private spectrogram: Spectrogram | null = null;
  private pitch: PitchTrack | null = null;
  private settings: StackSettings;
  private pending = false;

  /** `view` reads the Stack-wide zoom (see stack/timeZoom.ts); without it the whole Time Span shows. */
  constructor(name: string, settings: StackSettings, private readonly view?: () => TimeView) {
    this.settings = settings;
    this.element = document.createElement('section');
    this.element.className = 'track';
    this.nameElement = document.createElement('div');
    this.nameElement.className = 'track-name';
    this.nameElement.textContent = name;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'track-canvas';
    this.plotArea = document.createElement('div');
    this.plotArea.className = 'track-plot';
    this.plotArea.append(this.canvas);
    this.element.append(this.nameElement, this.plotArea);
    new ResizeObserver(() => this.requestDraw()).observe(this.canvas);
  }

  /** The Spectrogram currently shown, if any. */
  get currentSpectrogram(): Spectrogram | null {
    return this.spectrogram;
  }

  setSpectrogram(spec: Spectrogram | null): void {
    this.spectrogram = spec;
    this.requestDraw();
  }

  /** The F0 contour to draw over the Spectrogram (SPEC §10); null draws none. */
  setPitch(pitch: PitchTrack | null): void {
    if (pitch === this.pitch) return;
    this.pitch = pitch;
    this.requestDraw();
  }

  setSettings(settings: StackSettings): void {
    this.settings = settings;
    this.requestDraw();
  }

  /** The Spectrogram with its axes as drawn on screen (for Export Stack PNG). */
  get image(): HTMLCanvasElement {
    return this.canvas;
  }

  /** The time shown across the Spectrogram: the Time Span, or less when zoomed. */
  timeView(): TimeView {
    return this.view?.() ?? { startS: 0, endS: this.settings.timeSpanS };
  }

  /** The frequency axis the Spectrogram is drawn on. */
  frequencyAxis(): FrequencyAxis {
    return this.settings.frequencyAxis;
  }

  /** Redraw on the next animation frame (coalesces bursts of new frames). */
  requestDraw(): void {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      this.draw();
    });
  }

  private draw(): void {
    const dpr = window.devicePixelRatio || 1;
    const cssW = this.canvas.clientWidth;
    const cssH = this.canvas.clientHeight;
    if (cssW === 0 || cssH === 0) return;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    const plot = plotRect(cssW, cssH);
    const style = getComputedStyle(this.element);
    const fg = style.getPropertyValue('--fg').trim() || '#000';
    // Unrecorded time shows the colormap's quietest color (Inferno near-black, Grayscale white).
    const [r, g, b] = colorAt(this.settings.colormap, 0);
    const plotBg = `rgb(${r}, ${g}, ${b})`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = plotBg;
    ctx.fillRect(plot.x, plot.y, plot.w, plot.h);

    const { frequencyAxis, colormap } = this.settings;
    const view = this.timeView();
    if (this.spectrogram && this.spectrogram.frameCount > 0) {
      const image = renderSpectrogramImage(this.spectrogram, {
        width: Math.round(plot.w * dpr),
        height: Math.round(plot.h * dpr),
        timeSpanS: view.endS - view.startS,
        startS: view.startS,
        frequencyAxis,
        colormap,
        dynamicRangeDb: DYNAMIC_RANGE_DB,
      });
      const bitmap = new ImageData(image.data as Uint8ClampedArray<ArrayBuffer>, image.width, image.height);
      // Draw via an offscreen canvas so transparent (unrecorded) columns show the background.
      const off = new OffscreenCanvas(image.width, image.height);
      off.getContext('2d')!.putImageData(bitmap, 0, 0);
      ctx.drawImage(off, plot.x, plot.y, plot.w, plot.h);
    }
    if (this.pitch) this.drawContour(ctx, plot, this.pitch);

    ctx.strokeStyle = fg;
    ctx.fillStyle = fg;
    ctx.lineWidth = 1;
    ctx.font = `${FONT_PX}px system-ui, sans-serif`;
    ctx.strokeRect(plot.x + 0.5, plot.y + 0.5, plot.w - 1, plot.h - 1);

    // Frequency axis (left).
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const tick of frequencyTicks(frequencyAxis, plot.h)) {
      const y = plot.y + plot.h * (1 - tick.unit);
      ctx.beginPath();
      ctx.moveTo(plot.x - 6, Math.round(y) + 0.5);
      ctx.lineTo(plot.x, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.fillText(tick.label, plot.x - 9, y);
    }
    ctx.save();
    ctx.translate(14, plot.y + plot.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(frequencyAxisTitle(frequencyAxis), 0, 0);
    ctx.restore();

    // Time axis (bottom).
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const tick of timeTicks(view.endS, view.startS)) {
      const x = plot.x + plot.w * tick.unit;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, plot.y + plot.h);
      ctx.lineTo(Math.round(x) + 0.5, plot.y + plot.h + 6);
      ctx.stroke();
      ctx.fillText(tick.label, x, plot.y + plot.h + 8);
    }
    ctx.fillText(TIME_AXIS_TITLE, plot.x + plot.w / 2, plot.y + plot.h + 8 + FONT_PX + 6);
  }

  /** The F0 contour: cyan with a dark edge so it reads on Inferno and Grayscale, under the playhead and hover lines. */
  private drawContour(ctx: CanvasRenderingContext2D, plot: PlotRect, pitch: PitchTrack): void {
    const view = this.timeView();
    const paths = f0ContourPaths(pitch, {
      width: plot.w, height: plot.h, startS: view.startS, endS: view.endS, frequencyAxis: this.settings.frequencyAxis,
    });
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
    ctx.beginPath();
    for (const path of paths) {
      const [first] = path;
      ctx.moveTo(plot.x + first.x, plot.y + first.y);
      // A lone voiced frame gets a short tick so it still shows.
      if (path.length === 1) ctx.lineTo(plot.x + first.x + 1, plot.y + first.y);
      for (const p of path.slice(1)) ctx.lineTo(plot.x + p.x, plot.y + p.y);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3df2ff';
    ctx.stroke();
    ctx.restore();
  }
}
