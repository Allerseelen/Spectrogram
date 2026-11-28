/** A modulation slider's range (SPEC §9 table). */
export interface SliderSpec {
  readonly min: number;
  readonly max: number;
  readonly default: number;
  /** The marked normal-speech zone, [low, high]. */
  readonly normalZone: readonly [number, number];
}

/** F0 Shift, in cents. */
export const F0_SHIFT: SliderSpec = { min: -2400, max: 2400, default: 0, normalZone: [-1200, 1200] };

/** Formant Dispersion Scale k, as a factor. */
export const FORMANT_SCALE: SliderSpec = { min: 0.25, max: 4, default: 1, normalZone: [0.8, 1.25] };

/**
 * Where k sits on the Formant Dispersion Scale slider, 0 (0.25x) to 1 (4x).
 * Logarithmic, so 1x is in the middle and ×2 and ×0.5 are equally far from it.
 */
export function scaleToPosition(k: number): number {
  const { min, max } = FORMANT_SCALE;
  return Math.log(k / min) / Math.log(max / min);
}

/** The k at a slider position (inverse of `scaleToPosition`), rounded to 0.01 and clamped to the range. */
export function positionToScale(position: number): number {
  const { min, max } = FORMANT_SCALE;
  const k = Math.round(min * (max / min) ** position * 100) / 100;
  return Math.min(max, Math.max(min, k));
}

/** `×1.15`, `×1.00`: k with two decimals. */
export function formatScale(k: number): string {
  return `×${k.toFixed(2)}`;
}

/** `+400¢`, `−400¢` (true minus sign), `0¢`; rounded to whole cents. */
export function formatCents(cents: number): string {
  const c = Math.round(cents);
  if (c === 0) return '0¢';
  return `${c > 0 ? '+' : '−'}${Math.abs(c)}¢`;
}
