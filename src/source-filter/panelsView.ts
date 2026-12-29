import type { AnalysisSettings } from '../dsp/analysisSettings';
import { INFERNO, colorAt } from '../render/colormap';
import { frequencyTicks, frequencyToUnit, type FrequencyAxis } from '../render/frequencyAxis';
import type { PlotRect } from '../render/plotGeometry';
import { prepareHiDpiCanvas } from '../ui/hiDpiCanvas';
import { OUTPUT_GAIN_DB, type Snapshot } from './engine';
import { RollingSpectrogram } from './rollingSpectrogram';
import { formatNumber } from './text';

export const PANEL_AXIS: FrequencyAxis = { scale: 'linear', minHz: 0, maxHz: 5000 };
export const SPAN_S = 5;
/** Output levels (dB, as in the output spectrum) at the two ends of the spectrogram's colors. */
const SPECTROGRAM_TOP_DB = 5;
const SPECTROGRAM_RANGE_DB = 70;

const COLORS = {
  source: '#1f5fbf',
  filter: '#b34700',
  output: '#6a1b9a',
  envelope: '#8a8a8a',
  text: '#111111',
  frame: '#555555',
  grid: '#e4e4e4',
  guide: '#333333',
};
const MARGIN = { left: 66, right: 8, top: 34, bottom: 46, gap: 14 };
const FONT = 'system-ui, sans-serif';

interface LevelRange {
  readonly min: number;
  readonly max: number;
}
// Every panel spans 100 dB, so a difference in dB is equally wide in all three.
const SOURCE_RANGE: LevelRange = { min: -95, max: 5 };
const FILTER_RANGE: LevelRange = { min: -50, max: 50 };
const OUTPUT_RANGE: LevelRange = { min: -80, max: 20 };

/**
 * The four panels on one canvas and one frequency axis: glottal source
 * spectrum, filter function, output spectrum, and spectrogram.
 */
export class PanelsView {
  readonly canvas = document.createElement('canvas');
  private rolling: RollingSpectrogram | null = null;
  /** The spectrogram's columns, painted as they finish; same ring as `rolling.data`. */
  private readonly strip = document.createElement('canvas');
  private paintedColumns = 0;
  private sampleRate: number | null = null;
  /** The analysis that `rolling` uses now. */
  private shownAnalysis: AnalysisSettings | null = null;

  constructor(private analysis: AnalysisSettings) {
    this.canvas.className = 'panels-canvas';
    this.canvas.setAttribute('role', 'img');
  }

  open(sampleRate: number): void {
    this.sampleRate = sampleRate;
    this.rolling = null;
  }

  push(samples: Float32Array): void {
    this.rolling?.push(samples);
  }

  setAnalysis(analysis: AnalysisSettings): void {
    this.analysis = analysis; // the next draw changes the layout
  }

  setPaused(paused: boolean): void {
    if (paused) this.rolling?.pause();
    else if (this.rolling?.paused) {
      this.rolling.resume();
      this.paintedColumns = -1;
    }
  }

  clear(): void {
    this.rolling?.clear();
    this.paintedColumns = -1;
  }

  draw(s: Snapshot): void {
    const drawing = prepareHiDpiCanvas(this.canvas);
    if (!drawing) return;
    const { ctx, cssW, cssH, dpr } = drawing;
    const top = MARGIN.top;
    const h = cssH - MARGIN.top - MARGIN.bottom;
    const narrow = Math.min(170, Math.max(105, (cssW - MARGIN.left) * 0.15));
    const at = (i: number): PlotRect => ({ x: MARGIN.left + i * (narrow + MARGIN.gap), y: top, w: narrow, h });
    const [source, filter, output] = [at(0), at(1), at(2)];
    const x = at(3).x;
    const spectrogram: PlotRect = { x, y: top, w: Math.max(50, cssW - x - MARGIN.right), h };
    const yOf = (hz: number) => top + h * (1 - frequencyToUnit(PANEL_AXIS, hz));

    this.drawFrequencyAxis(ctx, source, output.x + output.w, yOf);
    drawPanel(ctx, source, 'Source', SOURCE_RANGE);
    drawPanel(ctx, filter, 'Filter', FILTER_RANGE);
    drawPanel(ctx, output, 'Output', OUTPUT_RANGE);

    const first = s.harmonics[0];
    drawFilterFunction(ctx, output, OUTPUT_RANGE, s, first.outputDb - gainNear(s, first.hz), yOf, COLORS.envelope, 2);
    drawHarmonics(ctx, source, SOURCE_RANGE, s, (n) => s.harmonics[n].sourceDb, yOf, COLORS.source);
    drawHarmonics(ctx, output, OUTPUT_RANGE, s, (n) => s.harmonics[n].outputDb, yOf, COLORS.output);
    drawFilterFunction(ctx, filter, FILTER_RANGE, s, 0, yOf, COLORS.filter, 3);

    this.drawSpectrogram(ctx, spectrogram, dpr);
    drawGuides(ctx, s, source.x, output.x + output.w, filter, spectrogram, yOf);
  }

  private drawFrequencyAxis(ctx: CanvasRenderingContext2D, plot: PlotRect, right: number, yOf: (hz: number) => number): void {
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const ticks = [0, ...frequencyTicks(PANEL_AXIS, plot.h, 30).map((t) => t.value)];
    for (const hz of ticks) {
      const y = yOf(hz);
      ctx.fillText(String(hz), plot.x - 8, y);
      ctx.fillRect(plot.x - 5, y - 0.5, 5, 1);
      if (hz > 0) {
        ctx.fillStyle = COLORS.grid;
        ctx.fillRect(plot.x, y - 0.5, right - plot.x, 1);
        ctx.fillStyle = COLORS.text;
      }
    }
    ctx.save();
    ctx.translate(12, plot.y + plot.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('Frequency (Hz)', 0, 0);
    ctx.restore();
  }

  private drawSpectrogram(ctx: CanvasRenderingContext2D, plot: PlotRect, dpr: number): void {
    ctx.fillStyle = COLORS.text;
    ctx.font = `bold 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('Spectrogram', plot.x + plot.w / 2, plot.y - 12);

    const [r, g, b] = colorAt(INFERNO, 0);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(plot.x, plot.y, plot.w, plot.h);

    const width = Math.round(plot.w * dpr);
    const height = Math.round(plot.h * dpr);
    const rolling = this.layOut(width, height);
    if (rolling && rolling.columnCount > 0) {
      this.paintNewColumns(rolling);
      // The newest column is at the right edge. The ring is drawn in two parts.
      const { head, columnCount } = rolling;
      const px = 1 / dpr;
      const draw = (from: number, count: number, to: number) => {
        if (count > 0) ctx.drawImage(this.strip, from, 0, count, height, plot.x + to * px, plot.y, count * px, plot.h);
      };
      ctx.imageSmoothingEnabled = false;
      if (columnCount >= width) draw(head, width - head, 0);
      draw(0, head, width - head);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = `16px ${FONT}`;
      ctx.textBaseline = 'middle';
      ctx.fillText('Select “Start sound”', plot.x + plot.w / 2, plot.y + plot.h / 2);
    }

    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = COLORS.text;
    ctx.textBaseline = 'top';
    for (let t = 0; t <= SPAN_S; t++) {
      const x = plot.x + plot.w * (1 - t / SPAN_S);
      ctx.textAlign = t === 0 ? 'right' : t === SPAN_S ? 'left' : 'center';
      ctx.fillRect(Math.min(x, plot.x + plot.w - 1), plot.y + plot.h, 1, 5);
      ctx.fillText(t === 0 ? 'now' : formatNumber(-t), x, plot.y + plot.h + 8);
    }
    ctx.textAlign = 'center';
    ctx.fillText('Time (s)', plot.x + plot.w / 2, plot.y + plot.h + 27);
  }

  /** The rolling spectrogram, changed to fit the plot and the analysis mode. */
  private layOut(width: number, height: number): RollingSpectrogram | null {
    if (this.sampleRate === null) return null;
    const layout = { analysis: this.analysis, width, height };
    if (!this.rolling) {
      this.rolling = new RollingSpectrogram(this.sampleRate, layout, {
        spanS: SPAN_S,
        frequencyAxis: PANEL_AXIS,
        colormap: INFERNO,
        ceilingDb: SPECTROGRAM_TOP_DB + OUTPUT_GAIN_DB,
        dynamicRangeDb: SPECTROGRAM_RANGE_DB,
      });
      this.shownAnalysis = this.analysis;
    } else if (this.rolling.width !== width || this.rolling.height !== height || this.shownAnalysis !== this.analysis) {
      this.rolling.setLayout(layout);
      this.shownAnalysis = this.analysis;
    } else {
      return this.rolling;
    }
    this.strip.width = width;
    this.strip.height = height;
    this.paintedColumns = 0;
    return this.rolling;
  }

  private paintNewColumns(rolling: RollingSpectrogram): void {
    const { width, height, columnCount } = rolling;
    const strip = this.strip.getContext('2d')!;
    if (this.paintedColumns < 0) {
      strip.clearRect(0, 0, width, height);
      this.paintedColumns = 0;
    }
    const fresh = Math.min(width, columnCount - this.paintedColumns);
    if (fresh <= 0) return;
    const image = new ImageData(rolling.data as Uint8ClampedArray<ArrayBuffer>, width, height);
    const from = (columnCount - fresh) % width;
    const first = Math.min(fresh, width - from);
    strip.putImageData(image, 0, 0, from, 0, first, height);
    if (fresh > first) strip.putImageData(image, 0, 0, 0, 0, fresh - first, height);
    this.paintedColumns = columnCount;
  }
}

function levelToX(plot: PlotRect, range: LevelRange, db: number): number {
  const unit = (db - range.min) / (range.max - range.min);
  return plot.x + plot.w * Math.min(1, Math.max(0, unit));
}

function drawPanel(ctx: CanvasRenderingContext2D, plot: PlotRect, title: string, range: LevelRange): void {
  ctx.strokeStyle = COLORS.frame;
  ctx.lineWidth = 1;
  ctx.strokeRect(plot.x + 0.5, plot.y + 0.5, plot.w - 1, plot.h - 1);
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(title, plot.x + plot.w / 2, plot.y - 12);
  ctx.font = `14px ${FONT}`;
  ctx.textBaseline = 'top';
  for (const db of [-80, -40, 0, 40]) {
    if (db < range.min || db > range.max) continue;
    const x = levelToX(plot, range, db);
    const label = formatNumber(db);
    const half = ctx.measureText(label).width / 2;
    ctx.fillRect(Math.min(plot.x + plot.w - 1, x), plot.y + plot.h, 1, 5);
    ctx.fillText(label, Math.min(plot.x + plot.w - half + 4, Math.max(plot.x + half - 4, x)), plot.y + plot.h + 8);
  }
  ctx.fillText('Amplitude (dB)', plot.x + plot.w / 2, plot.y + plot.h + 27);
}

function drawHarmonics(
  ctx: CanvasRenderingContext2D, plot: PlotRect, range: LevelRange, s: Snapshot,
  levelDb: (index: number) => number, yOf: (hz: number) => number, color: string,
): void {
  const spacing = yOf(0) - yOf(s.settings.f0Hz);
  const thickness = Math.min(3, Math.max(1.5, spacing * 0.35));
  ctx.fillStyle = color;
  s.harmonics.forEach((h, i) => {
    if (h.hz > PANEL_AXIS.maxHz) return;
    const right = levelToX(plot, range, levelDb(i));
    ctx.fillRect(plot.x, yOf(h.hz) - thickness / 2, right - plot.x, thickness);
  });
}

function drawFilterFunction(
  ctx: CanvasRenderingContext2D, plot: PlotRect, range: LevelRange, s: Snapshot,
  offsetDb: number, yOf: (hz: number) => number, color: string, width: number,
): void {
  ctx.beginPath();
  for (const p of s.filterFunction) ctx.lineTo(levelToX(plot, range, p.gainDb + offsetDb), yOf(p.hz));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Filter gain at `hz`, between the two nearest points of the filter function. */
function gainNear(s: Snapshot, hz: number): number {
  const f = s.filterFunction;
  const i = Math.min(f.length - 2, Math.floor(hz / f[1].hz));
  const t = (hz - f[i].hz) / f[1].hz;
  return f[i].gainDb * (1 - t) + f[i + 1].gainDb * t;
}

/** Dashed lines at F1, F2, and F3 across all four panels, labeled on the filter function and the spectrogram. */
function drawGuides(
  ctx: CanvasRenderingContext2D, s: Snapshot, left: number, right: number,
  filter: PlotRect, spectrogram: PlotRect, yOf: (hz: number) => number,
): void {
  const LABEL_HEIGHT = 19;
  let ceiling = Infinity;
  s.formants.forEach((hz, i) => {
    if (hz > PANEL_AXIS.maxHz) return;
    const y = yOf(hz);
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = COLORS.guide;
    line(ctx, left, right, y);
    ctx.strokeStyle = '#ffffff';
    line(ctx, spectrogram.x, spectrogram.x + spectrogram.w, y);
    ctx.setLineDash([]);

    // Labels of close formants move apart, upward from the lowest.
    const labelY = Math.max(filter.y + LABEL_HEIGHT / 2, Math.min(y, ceiling - LABEL_HEIGHT));
    ceiling = labelY;
    label(ctx, `F${i + 1}`, filter.x + 4, labelY);
    label(ctx, `F${i + 1}: ${formatNumber(hz)} Hz`, spectrogram.x + 6, labelY);
  });
}

function line(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.font = `bold 14px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(x, y - 9, ctx.measureText(text).width + 6, 18);
  ctx.fillStyle = COLORS.text;
  ctx.fillText(text, x + 3, y + 0.5);
}
