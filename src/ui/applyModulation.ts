import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import { derivationFrom } from '../stack/derivedTrack';
import type { Track } from '../stack/stack';
import { analyzeAndShow, type StackContext } from './stackContext';

/** Apply `params` to `source`: resolves once the Derived Track is in the Stack. */
export type ApplyModulation = (source: Track, params: ModulationParams) => Promise<void>;

/**
 * Apply (SPEC §9): modulate the source's original Recording (ADR 0001),
 * insert the result as a Derived Track below the source, then show its
 * Spectrogram. Rejects if modulation or analysis fails.
 */
export function createApplyModulation(
  context: StackContext & {
    modulate: (recording: Recording, params: ModulationParams) => Promise<Recording>;
  },
): ApplyModulation {
  const { stack, modulate } = context;
  return async (source, params) => {
    const derivation = derivationFrom(source, params);
    if (!derivation) return;
    const recording = await modulate(derivation.original, params);
    const track = stack.addDerivedTrack(source.id, recording, derivation);
    await analyzeAndShow(context, track.id, recording);
  };
}
