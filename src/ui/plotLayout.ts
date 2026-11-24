/** Space around a Track's Spectrogram for axis labels, in CSS pixels. */
export const PLOT_MARGIN = { left: 76, right: 16, top: 10, bottom: 48 };

export interface PlotRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The Spectrogram's rectangle inside a Track canvas of `cssW` x `cssH` CSS pixels. */
export function plotRect(cssW: number, cssH: number): PlotRect {
  return {
    x: PLOT_MARGIN.left,
    y: PLOT_MARGIN.top,
    w: Math.max(1, cssW - PLOT_MARGIN.left - PLOT_MARGIN.right),
    h: Math.max(1, cssH - PLOT_MARGIN.top - PLOT_MARGIN.bottom),
  };
}
