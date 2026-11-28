/**
 * A colormap is a 256-entry RGB lookup table (768 bytes, r,g,b interleaved).
 * Index 0 is the quietest level shown, 255 the Track's peak.
 */
export type Colormap = Uint8ClampedArray;

export const COLORMAP_SIZE = 256;

/** RGB of the colormap at t in [0, 1] (clamped). */
export function colorAt(map: Colormap, t: number): [number, number, number] {
  const i = colormapIndex(t) * 3;
  return [map[i], map[i + 1], map[i + 2]];
}

export function colormapIndex(t: number): number {
  const clamped = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return Math.round(clamped * (COLORMAP_SIZE - 1));
}

function fromPolynomial(coeffs: ReadonlyArray<readonly [number, number, number]>): Colormap {
  const map = new Uint8ClampedArray(COLORMAP_SIZE * 3);
  for (let i = 0; i < COLORMAP_SIZE; i++) {
    const t = i / (COLORMAP_SIZE - 1);
    for (let c = 0; c < 3; c++) {
      let v = 0;
      for (let p = coeffs.length - 1; p >= 0; p--) v = v * t + coeffs[p][c];
      map[i * 3 + c] = Math.round(Math.min(1, Math.max(0, v)) * 255);
    }
  }
  return map;
}

/**
 * Inferno (matplotlib), from a degree-6 polynomial fit of the reference
 * table. Within a few 8-bit steps of the original everywhere.
 */
export const INFERNO: Colormap = fromPolynomial([
  [0.0002189403691192265, 0.001651004631001012, -0.01948089843709184],
  [0.1065134194856116, 0.5639564367884091, 3.932712388889277],
  [11.60249308247187, -3.972853965665698, -15.9423941062914],
  [-41.70399613139459, 17.43639888205313, 44.35414519872813],
  [77.162935699427, -33.40235894210092, -81.80730925738993],
  [-71.31942824499214, 32.62606426397723, 73.20951985803202],
  [25.13112622477341, -12.24266895238567, -23.07032500287172],
]);

/**
 * Grayscale, Praat convention: white is the quietest level shown, black the
 * Track's peak. Dark-on-white prints well in lab reports.
 */
export const GRAYSCALE: Colormap = (() => {
  const map = new Uint8ClampedArray(COLORMAP_SIZE * 3);
  for (let i = 0; i < COLORMAP_SIZE; i++) map.fill(COLORMAP_SIZE - 1 - i, i * 3, i * 3 + 3);
  return map;
})();
