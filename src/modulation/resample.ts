/** Zero crossings of the sinc kernel on each side, at the kernel's cutoff. */
const ZERO_CROSSINGS = 16;
/** Kernel table entries per zero crossing (linear interpolation between them). */
const OVERSAMPLE = 512;

/** Blackman-windowed sinc, tabulated over [0, ZERO_CROSSINGS] zero crossings. */
const KERNEL = (() => {
  const table = new Float64Array(ZERO_CROSSINGS * OVERSAMPLE + 2);
  for (let i = 0; i < table.length; i++) {
    const u = i / OVERSAMPLE;
    if (u >= ZERO_CROSSINGS) continue;
    const sinc = u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
    const r = u / ZERO_CROSSINGS;
    table[i] = sinc * (0.42 + 0.5 * Math.cos(Math.PI * r) + 0.08 * Math.cos(2 * Math.PI * r));
  }
  return table;
})();

/**
 * Band-limited resampling by windowed-sinc interpolation (Blackman window):
 * output sample n is the input read at position `n * step`, so a step of 2
 * halves the length and doubles every frequency (relative to the sample
 * rate). For steps above 1 the kernel's cutoff drops to the new Nyquist
 * (1/step of the old one), so content that would fold is removed instead.
 */
export function resample(samples: Float32Array, step: number, outLength: number): Float32Array {
  if (!(step > 0)) throw new Error('Resampling step must be positive');
  const cutoff = Math.min(1, 1 / step);
  const halfWidth = ZERO_CROSSINGS / cutoff;
  const scale = cutoff * OVERSAMPLE;
  const out = new Float32Array(outLength);
  for (let n = 0; n < outLength; n++) {
    const t = n * step;
    const from = Math.max(0, Math.ceil(t - halfWidth));
    const to = Math.min(samples.length - 1, Math.floor(t + halfWidth));
    let s = 0;
    for (let m = from; m <= to; m++) {
      const x = Math.abs(t - m) * scale;
      const i = x | 0;
      const f = x - i;
      s += samples[m] * (KERNEL[i] + f * (KERNEL[i + 1] - KERNEL[i]));
    }
    out[n] = s * cutoff;
  }
  return out;
}
