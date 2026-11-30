import { microphoneErrorMessage } from '../audio/microphoneError';
import { durationS, type Recording } from '../audio/recording';
import { startRecording, type ActiveRecording } from '../audio/recorder';
import { MAX_RECORDING_S } from '../audio/recordingBuffer';
import type { Spectrogram } from '../dsp/spectrogram';
import type { Track, TrackId } from '../stack/stack';
import type { AnalysisClient } from '../worker/analysisClient';
import { LevelMeterView } from './levelMeterView';
import type { StackContext } from './stackContext';

/**
 * The "Record new Track" / "Stop" button, the "Re-record Selected Track"
 * button and the live input level meter (SPEC §2). Starting appends a Track
 * at the bottom of the Stack and records into it immediately; re-recording
 * asks before replacing a Track's Recording. When recording stops, the
 * Track's name field is focused for naming.
 */
export class RecordControl {
  readonly button: HTMLButtonElement;
  readonly reRecordButton: HTMLButtonElement;
  private readonly levelMeter = new LevelMeterView();
  private active: ActiveRecording | null = null;
  private starting = false;
  private stopRequested = false;

  constructor(
    private readonly options: StackContext & {
      client: AnalysisClient;
      /** Called with each new Recording once it is stored (settings are unlocked by then). */
      recorded: (recording: Recording) => void;
    },
  ) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'record-button';
    this.button.addEventListener('click', () => this.toggle());
    this.reRecordButton = document.createElement('button');
    this.reRecordButton.type = 'button';
    this.reRecordButton.className = 're-record-button';
    this.reRecordButton.textContent = 'Re-record Selected Track';
    this.reRecordButton.addEventListener('click', () => {
      const selected = options.stack.selectedTrack;
      if (selected) this.reRecord(selected.id);
    });
    options.stack.subscribe((e) => {
      if (e.type === 'recording-changed' || e.type === 'selected-track-changed') this.render();
    });
    this.render();
  }

  /** Every element the control puts in the Stack header. */
  get elements(): HTMLElement[] {
    return [this.button, this.reRecordButton, this.levelMeter.element];
  }

  get isRecording(): boolean {
    return this.options.stack.recordingTrack !== null;
  }

  /** Record new Track, or stop the current recording. */
  toggle(): void {
    if (this.isRecording) this.stop();
    else if (!this.starting) void this.record(this.options.stack.startRecordingNewTrack());
  }

  /**
   * Record again into a Track, after the user confirms replacing its
   * Recording. No-op while recording or if the user declines.
   */
  reRecord(id: TrackId): void {
    const { stack, confirm } = this.options;
    const track = stack.track(id);
    if (!track || this.isRecording || this.starting) return;
    if (track.recording && !confirm(`Replace the Recording in "${track.name}"? The old Recording will be lost.`)) {
      return;
    }
    const previous = this.options.stackView.trackView(id)?.currentSpectrogram ?? null;
    void this.record(stack.startReRecording(id), previous);
  }

  /** Stop recording early. No-op when not recording. */
  stop(): void {
    if (this.active) this.active.stop();
    else if (this.starting) this.stopRequested = true;
  }

  /**
   * Record into `track`, which the Stack has just marked as recording.
   * `previous` is the Spectrogram to show again if recording cannot start.
   */
  private async record(track: Track, previous: Spectrogram | null = null): Promise<void> {
    const { stack, stackView, client, settings, recorded, status } = this.options;
    const view = stackView.trackView(track.id);
    const { analysis } = settings();
    status('');
    view?.setSpectrogram(null);
    this.starting = true;
    this.stopRequested = false;
    this.render();
    let active: ActiveRecording;
    try {
      active = await startRecording({
        analysis,
        client,
        onFrames: (spec) => {
          view?.setSpectrogram(spec);
          // Past the Time Span, every Track scrolls to show the newest Time Span seconds.
          stackView.zoom.followRecording(spec.duration);
        },
        onInput: (samples) => this.levelMeter.push(samples),
      });
      this.active = active;
      view?.setSpectrogram(active.spectrogram);
      this.levelMeter.start();
    } catch (err) {
      stack.abandonRecording();
      view?.setSpectrogram(previous);
      status(microphoneErrorMessage(err) ?? `Could not start recording: ${(err as Error).message}`);
      return;
    } finally {
      this.starting = false;
      this.render();
    }
    if (this.stopRequested) active.stop();

    try {
      const result = await active.done;
      this.levelMeter.stop();
      stack.finishRecording(result.recording);
      view?.setSpectrogram(result.spectrogram);
      recorded(result.recording);
      const seconds = durationS(result.recording);
      const summary = `Recorded ${seconds.toFixed(2)} s at ${result.recording.sampleRate} Hz`;
      status(result.reachedLimit ? `Recording stopped at the ${MAX_RECORDING_S / 60}-minute limit. ${summary}` : summary);
      stackView.editName(track.id);
    } catch (err) {
      this.levelMeter.stop();
      stack.abandonRecording();
      view?.setSpectrogram(previous);
      status(`Recording failed: ${(err as Error).message}`);
    } finally {
      this.active = null;
      this.render();
    }
  }

  private render(): void {
    const recording = this.isRecording;
    this.button.textContent = recording ? 'Stop' : 'Record new Track';
    this.button.title = recording ? 'Stop recording (Esc)' : 'Record new Track (R)';
    this.button.classList.toggle('recording', recording);
    this.button.disabled = this.starting;
    this.reRecordButton.disabled = recording || this.starting || this.options.stack.selectedTrack === null;
  }
}
