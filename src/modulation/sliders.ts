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

/** `+400¢`, `−400¢` (true minus sign), `0¢`; rounded to whole cents. */
export function formatCents(cents: number): string {
  const c = Math.round(cents);
  if (c === 0) return '0¢';
  return `${c > 0 ? '+' : '−'}${Math.abs(c)}¢`;
}
