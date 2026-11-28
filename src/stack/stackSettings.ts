import { WIDEBAND, type AnalysisSettings } from '../dsp/analysisSettings';
import { DEFAULT_FREQUENCY_AXIS, type FrequencyAxis } from '../render/frequencyAxis';
import { INFERNO, type Colormap } from '../render/colormap';

/**
 * Settings shared by every Track in the Stack (SPEC §3, §5). There are no
 * per-Track overrides. Later tickets add the controls that change these.
 */
export interface StackSettings {
  /** Time Span in seconds: the length of the shared time axis. */
  readonly timeSpanS: number;
  /** The longest a new Recording can run, in seconds: the last chosen Time Span preset (Fit to signal leaves it). */
  readonly recordingLimitS: number;
  readonly analysis: AnalysisSettings;
  readonly frequencyAxis: FrequencyAxis;
  readonly colormap: Colormap;
  /** Draw the measured F0 contour over every Spectrogram (SPEC §10). Display only: no re-analysis. */
  readonly showF0Contour: boolean;
}

export const DEFAULT_TIME_SPAN_S = 10;

export const DEFAULT_STACK_SETTINGS: StackSettings = {
  timeSpanS: DEFAULT_TIME_SPAN_S,
  recordingLimitS: DEFAULT_TIME_SPAN_S,
  analysis: WIDEBAND,
  frequencyAxis: DEFAULT_FREQUENCY_AXIS,
  colormap: INFERNO,
  showF0Contour: false,
};
