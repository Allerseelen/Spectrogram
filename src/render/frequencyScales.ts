/**
 * Frequency scales for the Stack's frequency axis (SPEC §5): a monotonic warp
 * from Hz to the scale's own units, and its inverse. Only relative positions
 * are drawn, so the units themselves (and the log base) do not matter.
 */
export type FrequencyScaleId = 'linear' | 'log' | 'bark' | 'mel';

export const FREQUENCY_SCALES: ReadonlyArray<{ readonly id: FrequencyScaleId; readonly name: string }> = [
  { id: 'linear', name: 'Linear' },
  { id: 'log', name: 'Log' },
  { id: 'bark', name: 'Bark' },
  { id: 'mel', name: 'Mel' },
];

interface Warp {
  forward(hz: number): number;
  inverse(units: number): number;
}

// Bark and Mel deliberately use Praat's formulas (hertzToBark, hertzToMel) so the axis matches Praat.
const WARPS: Record<FrequencyScaleId, Warp> = {
  linear: { forward: (hz) => hz, inverse: (u) => u },
  log: { forward: (hz) => Math.log(hz), inverse: (u) => Math.exp(u) },
  bark: { forward: (hz) => 7 * Math.asinh(hz / 650), inverse: (z) => 650 * Math.sinh(z / 7) },
  mel: { forward: (hz) => 550 * Math.log1p(hz / 550), inverse: (m) => 550 * Math.expm1(m / 550) },
};

/** Hz to the scale's units (Hz, ln Hz, Bark, mel). */
export function hzToScale(scale: FrequencyScaleId, hz: number): number {
  return WARPS[scale].forward(hz);
}

/** The scale's units back to Hz. */
export function scaleToHz(scale: FrequencyScaleId, units: number): number {
  return WARPS[scale].inverse(units);
}
