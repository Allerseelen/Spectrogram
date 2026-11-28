import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import { derivationFrom } from '../stack/derivedTrack';
import type { AnalyzeRecording } from '../stack/redraw';
import { sameValue } from '../stack/settingsStore';
import type { Stack, Track } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import type { StackView } from './stackView';

/** Apply `params` to `source`: resolves once the Derived Track is in the Stack. */
export type ApplyModulation = (source: Track, params: ModulationParams) => Promise<void>;

/**
 * Apply (SPEC §9): modulate the source's original Recording (ADR 0001),
 * insert the result as a Derived Track below the source, then show its
 * Spectrogram. Rejects if modulation or analysis fails.
 */
export function createApplyModulation(options: {
  stack: Stack;
  stackView: StackView;
  analyze: AnalyzeRecording;
  settings: () => StackSettings;
  modulate: (recording: Recording, params: ModulationParams) => Promise<Recording>;
}): ApplyModulation {
  const { stack, stackView, analyze, settings, modulate } = options;
  return async (source, params) => {
    const derivation = derivationFrom(source, params);
    if (!derivation) return;
    const recording = await modulate(derivation.original, params);
    const track = stack.addDerivedTrack(source.id, recording, derivation);
    const analysis = settings().analysis;
    const spectrogram = await analyze(recording, analysis);
    // If the analysis settings changed meanwhile, the Stack redraw has re-analysed this Track.
    if (sameValue(settings().analysis, analysis) && stack.track(track.id)?.recording === recording) {
      stackView.trackView(track.id)?.setSpectrogram(spectrogram);
    }
  };
}
