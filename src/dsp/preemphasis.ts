/**
 * Pre-emphasis (SPEC §5), applied Praat-style in the spectral domain:
 * +6 dB per octave, 0 dB at 1 kHz. Being a per-bin dB offset it needs no
 * filter state, so streaming and whole-signal analysis agree exactly.
 */
export const PREEMPHASIS_DB_PER_OCTAVE = 6;
const REFERENCE_HZ = 1000;

/** dB offset to add to each bin of an FFT with `binCount` bins spaced `binHz`. */
export function preemphasisGainsDb(binCount: number, binHz: number): Float32Array {
  const gains = new Float32Array(binCount);
  for (let k = 0; k < binCount; k++) {
    // Bin 0 (DC) has no octave position; treat it as half a bin.
    const f = Math.max(k, 0.5) * binHz;
    gains[k] = PREEMPHASIS_DB_PER_OCTAVE * Math.log2(f / REFERENCE_HZ);
  }
  return gains;
}
