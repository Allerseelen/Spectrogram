import { hzToScale } from '../render/frequencyScales';
import { prepareHiDpiCanvas } from '../ui/hiDpiCanvas';
import { REFERENCE_VOWELS, type Snapshot } from './engine';
import { atLength } from './text';

// The axes stay the same at every vocal tract length, so that the vowels are
// seen to move. They reach every F1 and F2 that the controls allow.
const F1_RANGE = { min: 170, max: 1760 };
const F2_RANGE = { min: 430, max: 4600 };
const F1_TICKS = [200, 300, 400, 500, 700, 1000, 1400];
const F2_TICKS = [500, 700, 1000, 1400, 2000, 3000, 4000];
const MARGIN = { left: 58, right: 10, top: 34, bottom: 46 };
const FONT = 'system-ui, sans-serif';

/** Position between the ends of a range, 0 to 1, spaced as on the Bark scale. */
function barkUnit(range: { min: number; max: number }, hz: number): number {
  const lo = hzToScale('bark', range.min);
  return (hzToScale('bark', hz) - lo) / (hzToScale('bark', range.max) - lo);
}

/** F1 increases downward and F2 increases leftward, so the chart resembles the vowel quadrilateral. */
export class VowelChartView {
  readonly canvas = document.createElement('canvas');

  constructor() {
    this.canvas.className = 'vowel-chart-canvas';
    this.canvas.setAttribute('role', 'img');
  }

  draw(s: Snapshot): void {
    const drawing = prepareHiDpiCanvas(this.canvas);
    if (!drawing) return;
    const { ctx, cssW, cssH } = drawing;
    const plot = {
      x: MARGIN.left,
      y: MARGIN.top,
      w: cssW - MARGIN.left - MARGIN.right,
      h: cssH - MARGIN.top - MARGIN.bottom,
    };
    const xOf = (f2: number) => plot.x + plot.w * (1 - barkUnit(F2_RANGE, f2));
    const yOf = (f1: number) => plot.y + plot.h * barkUnit(F1_RANGE, f1);

    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText('Vowel chart', plot.x + plot.w / 2, plot.y - 12);

    ctx.font = `14px ${FONT}`;
    ctx.textBaseline = 'top';
    for (const hz of F2_TICKS) {
      ctx.fillStyle = '#e4e4e4';
      ctx.fillRect(xOf(hz), plot.y, 1, plot.h);
      ctx.fillStyle = '#111111';
      ctx.fillText(String(hz), xOf(hz), plot.y + plot.h + 8);
    }
    ctx.fillText('F2 (Hz)', plot.x + plot.w / 2, plot.y + plot.h + 27);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (const hz of F1_TICKS) {
      ctx.fillStyle = '#e4e4e4';
      ctx.fillRect(plot.x, yOf(hz), plot.w, 1);
      ctx.fillStyle = '#111111';
      ctx.fillText(String(hz), plot.x - 8, yOf(hz));
    }
    ctx.save();
    ctx.translate(12, plot.y + plot.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('F1 (Hz)', 0, 0);
    ctx.restore();
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = 1;
    ctx.strokeRect(plot.x + 0.5, plot.y + 0.5, plot.w - 1, plot.h - 1);

    // The marker's lines go under the symbols, and its ring around them.
    const mx = xOf(s.formants[1]);
    const my = yOf(s.formants[0]);
    ctx.strokeStyle = '#c0262d';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(plot.x, my);
    ctx.lineTo(mx, my);
    ctx.lineTo(mx, plot.y + plot.h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const v of REFERENCE_VOWELS) {
      const x = xOf(atLength(v.f2Hz, s));
      const y = yOf(atLength(v.f1Hz, s));
      const closest = s.closestVowels.includes(v);
      ctx.font = `${closest ? 'bold 23px' : '19px'} ${FONT}`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(v.ipa, x, y);
      ctx.fillStyle = closest ? '#111111' : '#555555';
      ctx.fillText(v.ipa, x, y);
      if (closest) ctx.fillRect(x - 8, y + 12, 16, 2.5);
    }
    ctx.strokeStyle = '#c0262d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(mx, my, 16, 0, 2 * Math.PI);
    ctx.stroke();
  }
}
