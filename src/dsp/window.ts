/**
 * Praat-style Gaussian analysis window.
 *
 * Praat's "window length" for a Gaussian is the *effective* length; the
 * physical window is twice as long. Over the physical window, with
 * phase = (i - mid) / n in [-0.5, 0.5]:
 *
 *   w = (exp(-48 * phase^2) - exp(-12)) / (1 - exp(-12))
 *
 * so the window falls to (almost exactly) zero at both edges.
 */
export function gaussianWindow(physicalSamples: number): Float64Array {
  const n = physicalSamples;
  const w = new Float64Array(n);
  const edge = Math.exp(-12);
  const mid = (n - 1) / 2;
  for (let i = 0; i < n; i++) {
    const phase = (i - mid) / n;
    w[i] = (Math.exp(-48 * phase * phase) - edge) / (1 - edge);
  }
  return w;
}
