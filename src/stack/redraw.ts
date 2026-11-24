import type { AnalysisSettings } from '../dsp/analysisSettings';
import type { Spectrogram } from '../dsp/spectrogram';
import type { Recording } from '../audio/recorder';
import type { StackSettings } from './stackSettings';
import { sameValue, type SettingsChange } from './settingsStore';

/** What the Stack redraw needs from a Track. `recording` is null while the Track is empty or recording. */
export interface RedrawableTrack {
  readonly recording: Recording | null;
  setSettings(settings: StackSettings): void;
  setSpectrogram(spec: Spectrogram | null): void;
}

/** Analyse a stored Recording with the given settings (the app passes the analysis worker). */
export type AnalyzeRecording = (recording: Recording, analysis: AnalysisSettings) => Promise<Spectrogram>;

/**
 * Returns the function the Stack calls on every settings change. It passes
 * the new settings to every Track (display-only changes such as the colormap
 * just redraw), and when the analysis settings changed it re-analyses every
 * Track from its stored Recording. A result is dropped if the analysis
 * settings changed again meanwhile, or the Track's Recording was replaced.
 * Rejects with an AggregateError if any analysis failed (after applying the rest).
 */
export function createStackRedraw(analyze: AnalyzeRecording) {
  let analysisGeneration = 0;

  return async function redraw(change: SettingsChange, tracks: readonly RedrawableTrack[]): Promise<void> {
    if (change.settings === change.previous) return;
    for (const track of tracks) track.setSettings(change.settings);
    if (sameValue(change.settings.analysis, change.previous.analysis)) return;

    const generation = ++analysisGeneration;
    const analysis = change.settings.analysis;
    const results = await Promise.allSettled(
      tracks.map(async (track) => {
        const recording = track.recording;
        if (!recording) return;
        const spec = await analyze(recording, analysis);
        if (generation === analysisGeneration && track.recording === recording) track.setSpectrogram(spec);
      }),
    );
    const errors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
    if (errors.length > 0) throw new AggregateError(errors, 'Re-analysis failed for some Tracks');
  };
}
