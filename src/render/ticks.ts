/** A labelled axis tick. `unit` is its position along the axis, 0..1. */
export interface Tick {
  readonly value: number;
  readonly unit: number;
  readonly label: string;
}

/**
 * Smallest "nice" step (1, 2 or 5 times a power of ten) that puts at most
 * `maxTicks` intervals across `span`.
 */
export function niceStep(span: number, maxTicks: number): number {
  const rough = span / maxTicks;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  for (const m of [1, 2, 5, 10]) if (m * magnitude >= rough - 1e-12) return m * magnitude;
  return 10 * magnitude;
}

/** Multiples of `step` within [min, max]. */
export function multiplesIn(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  const first = Math.ceil(min / step - 1e-9);
  for (let i = first; i * step <= max + 1e-9 * step; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}
