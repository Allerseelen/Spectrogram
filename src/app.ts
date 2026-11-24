import { startRecording, type ActiveRecording, type Recording } from './audio/recorder';
import { createStackRedraw, type RedrawableTrack } from './stack/redraw';
import { StackSettingsStore } from './stack/settingsStore';
import { createFrequencyAxisControls } from './ui/frequencyAxisControls';
import { createSettingsControls } from './ui/settingsControls';
import { TrackView } from './ui/trackView';
import { AnalysisClient } from './worker/analysisClient';

/**
 * Wires the page together. Walking skeleton: one Track, one Record/Stop
 * button. The Stack (ticket #3) replaces the single TrackView here.
 */
export function createApp(root: HTMLElement): void {
  const store = new StackSettingsStore();
  const client = new AnalysisClient();

  root.innerHTML = '';
  const header = document.createElement('header');
  header.className = 'stack-header';
  const recordButton = document.createElement('button');
  recordButton.type = 'button';
  recordButton.className = 'record-button';
  const status = document.createElement('span');
  status.className = 'status';
  status.setAttribute('role', 'status');
  header.append(recordButton, ...createSettingsControls(store), createFrequencyAxisControls(store), status);

  const view = new TrackView('Track 1', store.settings);
  let storedRecording: Recording | null = null;
  root.append(header, view.element);

  // Every Track the Stack redraws on a settings change (ticket #3 makes this the Stack's list).
  const tracks: RedrawableTrack[] = [{
    get recording() { return storedRecording; },
    setSettings: (s) => view.setSettings(s),
    setSpectrogram: (spec) => view.setSpectrogram(spec),
  }];
  const redraw = createStackRedraw((recording, analysis) => {
    const job = client.start(recording.sampleRate, analysis);
    job.push(recording.samples.slice()); // the worker takes the buffer; keep the stored audio
    return job.finish();
  });
  store.subscribe((change) => {
    redraw(change, tracks).catch((err) => { status.textContent = `Redraw failed: ${(err as Error).message}`; });
  });

  let active: ActiveRecording | null = null;
  let starting = false;

  function render(): void {
    recordButton.textContent = active ? 'Stop' : 'Record';
    recordButton.classList.toggle('recording', active !== null);
    recordButton.disabled = starting;
  }

  async function record(): Promise<void> {
    const settings = store.settings;
    store.setLocked(true);
    starting = true;
    status.textContent = '';
    render();
    try {
      active = await startRecording({
        maxSeconds: settings.timeSpanS,
        analysis: settings.analysis,
        client,
        onFrames: (spec) => view.setSpectrogram(spec),
      });
      storedRecording = null;
      view.setSpectrogram(active.spectrogram);
    } catch (err) {
      status.textContent = `Could not start recording: ${(err as Error).message}`;
      active = null;
    } finally {
      starting = false;
      render();
    }
    if (!active) {
      store.setLocked(false);
      return;
    }
    try {
      const result = await active.done;
      storedRecording = result.recording;
      view.setSpectrogram(result.spectrogram);
      const seconds = result.recording.samples.length / result.recording.sampleRate;
      status.textContent = `Recorded ${seconds.toFixed(2)} s at ${result.recording.sampleRate} Hz`;
    } catch (err) {
      status.textContent = `Recording failed: ${(err as Error).message}`;
    } finally {
      active = null;
      store.setLocked(false);
      render();
    }
  }

  recordButton.addEventListener('click', () => {
    if (active) active.stop();
    else void record();
  });
  render();
}
