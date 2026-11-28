import { trackPitch, type PitchTrack } from './pitch';
import { pitchMarks, type PitchMarks } from './pitchMarks';
import { psola } from './psola';

/** Slider values for one modulation (SPEC §9). */
export interface ModulationParams {
  /** F0 Shift in cents, -2400 to +2400. */
  readonly f0ShiftCents: number;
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

export function analyseSource(samples: Float32Array, sampleRate: number): SourceAnalysis {
  const pitch = trackPitch(samples, sampleRate);
  return { pitch, marks: pitchMarks(samples, sampleRate, pitch) };
}

/** 2^(cents/1200). */
export function centsToRatio(cents: number): number {
  return 2 ** (cents / 1200);
}

/**
 * The modulated audio for `params`, the same length and sample rate as the
 * source. Pure: the source samples are not changed.
 */
export function modulate(
  samples: Float32Array,
  sampleRate: number,
  params: ModulationParams,
  analysis: SourceAnalysis = analyseSource(samples, sampleRate),
): Float32Array {
  return psola(samples, sampleRate, analysis.marks, {
    pitchFactor: centsToRatio(params.f0ShiftCents),
    durationFactor: 1,
  });
}
