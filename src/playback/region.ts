/** A stretch of a Track's time, in seconds from the start of its Recording. */
export interface Region {
  readonly startS: number;
  readonly endS: number;
}

/**
 * Order a Region start to end and clamp it to a Recording of `durationS`.
 * Returns null when nothing of it is left.
 */
export function clampRegion(region: Region, durationS: number): Region | null {
  const clamp = (t: number) => Math.min(durationS, Math.max(0, t));
  const startS = clamp(Math.min(region.startS, region.endS));
  const endS = clamp(Math.max(region.startS, region.endS));
  return endS > startS ? { startS, endS } : null;
}
