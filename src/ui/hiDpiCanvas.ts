/** A cleared 2D context that draws in CSS pixels on a high-DPI canvas. */
export interface HiDpiDrawing {
  readonly ctx: CanvasRenderingContext2D;
  /** Canvas size in CSS pixels. */
  readonly cssW: number;
  readonly cssH: number;
  /** Device pixels per CSS pixel. */
  readonly dpr: number;
}

/**
 * Get `canvas` ready to draw: its backing store sized to its CSS size times
 * `devicePixelRatio`, the context scaled so coordinates are CSS pixels, and
 * everything cleared. Null while the canvas is hidden (zero size) or has no
 * 2D context.
 */
export function prepareHiDpiCanvas(canvas: HTMLCanvasElement): HiDpiDrawing | null {
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW === 0 || cssH === 0) return null;
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  return { ctx, cssW, cssH, dpr };
}
