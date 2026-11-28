import { f0SearchRange, trackPitch, type PitchTrack } from './pitch';
import { MAX_PERIOD_S, pitchMarks, type PitchMarks } from './pitchMarks';
import { psola } from './psola';
import { resample } from './resample';

/** Slider values for one modulation (SPEC §9). */
export interface ModulationParams {
  /** F0 Shift in cents, -2400 to +2400. */
  readonly f0ShiftCents: number;
  /** Formant Dispersion Scale k, 0.25 to 4; omitted means 1. */
  readonly formantScale?: number;
}

/**
 * What modulation needs to know about a source Recording, independent of
 * the slider values: computed once per Recording and reused for every
 * Preview and Apply. Pitch marks are sample indices into the source, so
 * they also serve the Formant Dispersion Scale (Praat relabels the sample
 * rate rather than moving samples).
 */
export interface SourceAnalysis {
  readonly pitch: PitchTrack;
  readonly marks: PitchMarks;
}

/** `f0ShiftCents`: for a Derived Track's Recording, its F0 Shift, so F0 is searched around it. */
export function analyseSource(samples: Float32Array, sampleRate: number, f0ShiftCents = 0): SourceAnalysis {
  const pitch = trackPitch(samples, sampleRate, f0SearchRange(f0ShiftCents));
  return { pitch, marks: pitchMarks(samples, sampleRate, pitch) };
}

/** 2^(cents/1200). */
export function centsToRatio(cents: number): number {
  return 2 ** (cents / 1200);
}

/**
 * The modulated audio for `params`, the same length and sample rate as the
 * source. Pure: the source samples are not changed.
 *
 * Praat "Change gender" (ADR 0001): the samples are relabeled as being at
 * k x the sample rate, which multiplies every frequency (formants and F0)
 * by k and divides the duration by k. PSOLA then sets F0 to the shifted
 * value (pitch factor 2^(c/1200) / k) and restores the duration (duration
 * factor k), and the result is resampled back to the source rate. Pitch
 * marks are sample indices, so the source's marks serve every k.
 */
export function modulate(
  samples: Float32Array,
  sampleRate: number,
  params: ModulationParams,
  analysis: SourceAnalysis = analyseSource(samples, sampleRate),
): Float32Array {
  const k = params.formantScale ?? 1;
  if (!(k > 0)) throw new Error('Formant Dispersion Scale must be positive');
  const shifted = psola(
    samples,
    sampleRate * k,
    analysis.marks,
    { pitchFactor: centsToRatio(params.f0ShiftCents) / k, durationFactor: k },
    { maxMarkGap: MAX_PERIOD_S * sampleRate },
  );
  return k === 1 ? shifted : resample(shifted, k, samples.length);
}
