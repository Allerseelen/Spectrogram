import { analysisLabel } from './dsp/analysisSettings';
import { startRecording, type ActiveRecording } from './audio/recorder';
import { DEFAULT_STACK_SETTINGS, type StackSettings } from './stack/stackSettings';
import { TrackView } from './ui/trackView';
import { AnalysisClient } from './worker/analysisClient';

/**
 * Wires the page together. Walking skeleton: one Track, one Record/Stop
 * button. The Stack (ticket #3) replaces the single TrackView here.
 */
export function createApp(root: HTMLElement): void {
  const settings: StackSettings = DEFAULT_STACK_SETTINGS;
  const client = new AnalysisClient();

  root.innerHTML = '';
  const header = document.createElement('header');
  header.className = 'stack-header';
  const recordButton = document.createElement('button');
  recordButton.type = 'button';
  recordButton.className = 'record-button';
  const mode = document.createElement('span');
  mode.className = 'analysis-mode';
  mode.textContent = analysisLabel(settings.analysis);
  const status = document.createElement('span');
  status.className = 'status';
  status.setAttribute('role', 'status');
  header.append(recordButton, mode, status);

  const track = new TrackView('Track 1', settings);
  root.append(header, track.element);

  let active: ActiveRecording | null = null;
  let starting = false;

  function render(): void {
    recordButton.textContent = active ? 'Stop' : 'Record';
    recordButton.classList.toggle('recording', active !== null);
    recordButton.disabled = starting;
  }

  async function record(): Promise<void> {
    starting = true;
    status.textContent = '';
    render();
    try {
      active = await startRecording({
        maxSeconds: settings.timeSpanS,
        analysis: settings.analysis,
        client,
        onFrames: (spec) => track.setSpectrogram(spec),
      });
      track.setSpectrogram(active.spectrogram);
    } catch (err) {
      status.textContent = `Could not start recording: ${(err as Error).message}`;
      active = null;
    } finally {
      starting = false;
      render();
    }
    if (!active) return;
    try {
      const result = await active.done;
      track.setSpectrogram(result.spectrogram);
      const seconds = result.recording.samples.length / result.recording.sampleRate;
      status.textContent = `Recorded ${seconds.toFixed(2)} s at ${result.recording.sampleRate} Hz`;
    } catch (err) {
      status.textContent = `Recording failed: ${(err as Error).message}`;
    } finally {
      active = null;
      render();
    }
  }

  recordButton.addEventListener('click', () => {
    if (active) active.stop();
    else void record();
  });
  render();
}
