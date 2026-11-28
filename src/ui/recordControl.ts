import { startRecording, type ActiveRecording, type Recording } from '../audio/recorder';
import type { Stack } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import type { AnalysisClient } from '../worker/analysisClient';
import type { StackView } from './stackView';

/**
 * The "Record new Track" / "Stop" button (SPEC §2). Starting appends a
 * Track at the bottom of the Stack and records into it immediately; when
 * recording stops, the new Track's name field is focused for naming.
 */
export class RecordControl {
  readonly button: HTMLButtonElement;
  private active: ActiveRecording | null = null;
  private starting = false;
  private stopRequested = false;

  constructor(
    private readonly options: {
      stack: Stack;
      stackView: StackView;
      client: AnalysisClient;
      settings: () => StackSettings;
      /** Called with the new Track's Recording once it is stored (settings are unlocked by then). */
      recorded: (recording: Recording) => void;
      status: (message: string) => void;
    },
  ) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'record-button';
    this.button.addEventListener('click', () => this.toggle());
    options.stack.subscribe((e) => {
      if (e.type === 'recording-changed') this.render();
    });
    this.render();
  }

  get isRecording(): boolean {
    return this.options.stack.recordingTrack !== null;
  }

  /** Record new Track, or stop the current recording. */
  toggle(): void {
    if (this.isRecording) this.stop();
    else void this.recordNewTrack();
  }

  /** Stop recording early. No-op when not recording. */
  stop(): void {
    if (this.active) this.active.stop();
    else if (this.starting) this.stopRequested = true;
  }

  private async recordNewTrack(): Promise<void> {
    const { stack, stackView, client, settings, recorded, status } = this.options;
    if (this.isRecording) return;
    const track = stack.startRecordingNewTrack();
    const view = stackView.trackView(track.id);
    const { recordingLimitS, analysis } = settings();
    status('');
    this.starting = true;
    this.stopRequested = false;
    this.render();
    let active: ActiveRecording;
    try {
      active = await startRecording({
        maxSeconds: recordingLimitS,
        analysis,
        client,
        onFrames: (spec) => view?.setSpectrogram(spec),
      });
      this.active = active;
      view?.setSpectrogram(active.spectrogram);
    } catch (err) {
      stack.abandonRecording();
      status(`Could not start recording: ${(err as Error).message}`);
      return;
    } finally {
      this.starting = false;
      this.render();
    }
    if (this.stopRequested) active.stop();

    try {
      const result = await active.done;
      stack.finishRecording(result.recording);
      view?.setSpectrogram(result.spectrogram);
      recorded(result.recording);
      const seconds = result.recording.samples.length / result.recording.sampleRate;
      status(`Recorded ${seconds.toFixed(2)} s at ${result.recording.sampleRate} Hz`);
      stackView.editName(track.id);
    } catch (err) {
      stack.abandonRecording();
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
  }
}
