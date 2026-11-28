import type { Recording } from '../audio/recording';
import type { AnalyzeRecording } from '../stack/redraw';
import { sameValue } from '../stack/settingsStore';
import type { Stack, TrackId } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import type { StackView } from './stackView';

/** What the Stack header controls share: the Stack, its view, analysis, the settings and the status line. */
export interface StackContext {
  readonly stack: Stack;
  readonly stackView: StackView;
  /** Analyse a stored Recording in the worker. */
  readonly analyze: AnalyzeRecording;
  /** The current Stack settings. */
  readonly settings: () => StackSettings;
  /** Show a plain message in the header's status line. */
  readonly status: (message: string) => void;
}

/**
 * Analyse a Track's stored Recording with the current analysis settings and
 * show the Spectrogram, unless the analysis settings changed meanwhile (the
 * Stack redraw has re-analysed the Track then) or the Track's Recording was
 * replaced. Rejects if the analysis fails.
 */
export async function analyzeAndShow(context: StackContext, trackId: TrackId, recording: Recording): Promise<void> {
  const { stack, stackView, analyze, settings } = context;
  const analysis = settings().analysis;
  const spectrogram = await analyze(recording, analysis);
  if (sameValue(settings().analysis, analysis) && stack.track(trackId)?.recording === recording) {
    stackView.trackView(trackId)?.setSpectrogram(spectrogram);
  }
}
