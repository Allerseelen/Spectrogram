import { SPEED_OF_SOUND_CM_S, lengthScale, uniformTubeResonance, type SynthSettings } from './settings';

/** Every resonance has the same bandwidth. */
export const BANDWIDTH_HZ = 60;
/** F3 stays at least this far above F2, at the reference length, so that they do not collide in /i/. */
const MIN_F2_F3_GAP_HZ = 600;

export type FormantFrequencies = readonly [number, number, number];

/** F1, F2, and F3 in Hz for the current vocal tract length. */
export function formantFrequencies(settings: SynthSettings): FormantFrequencies {
  const { f1RefHz, f2RefHz, tractLengthCm } = settings;
  const k = lengthScale(tractLengthCm);
  const f3 = Math.max(uniformTubeResonance(3, tractLengthCm), (f2RefHz + MIN_F2_F3_GAP_HZ) * k);
  return [f1RefHz * k, f2RefHz * k, f3];
}

/** Complex gain of the vocal tract filter at one frequency. */
export interface Gain {
  re: number;
  im: number;
}

/**
 * The vocal tract filter: a product of resonances, with a gain of 1 (0 dB)
 * near 0 Hz.
 *
 * The product of all resonances of a uniform tube is 1 / cosh(p * L / c), with
 * p = pi * bandwidth + j * 2 * pi * f. Starting from that and exchanging its
 * first three resonances for F1, F2, and F3 includes every higher resonance
 * exactly, so the upper formants are not weakened.
 */
export function vocalTractFilter(settings: SynthSettings): (hz: number, out: Gain) => Gain {
  const tau = settings.tractLengthCm / SPEED_OF_SOUND_CM_S;
  const sigma = Math.PI * BANDWIDTH_HZ;
  const squared = (hz: number) => (2 * Math.PI * hz) ** 2;
  const tube = [1, 2, 3].map((n) => squared(uniformTubeResonance(n, settings.tractLengthCm)));
  const formants = formantFrequencies(settings).map(squared);
  const coshA = Math.cosh(sigma * tau);
  const sinhA = Math.sinh(sigma * tau);

  return (hz, out) => {
    const omega = 2 * Math.PI * hz;
    // p squared
    const pr = sigma * sigma - omega * omega;
    const pi = 2 * sigma * omega;
    // 1 / cosh(p * tau)
    const cr = coshA * Math.cos(omega * tau);
    const ci = sinhA * Math.sin(omega * tau);
    const c2 = cr * cr + ci * ci;
    let re = cr / c2;
    let im = -ci / c2;
    for (let n = 0; n < 3; n++) {
      // Multiply by (1 + p^2 / tube) / (1 + p^2 / formant).
      const nr = 1 + pr / tube[n];
      const ni = pi / tube[n];
      const dr = 1 + pr / formants[n];
      const di = pi / formants[n];
      const d2 = dr * dr + di * di;
      const qr = (nr * dr + ni * di) / d2;
      const qi = (ni * dr - nr * di) / d2;
      const t = re * qr - im * qi;
      im = re * qi + im * qr;
      re = t;
    }
    out.re = re;
    out.im = im;
    return out;
  };
}
