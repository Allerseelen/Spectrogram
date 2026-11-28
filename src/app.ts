import { Stack } from './stack/stack';
import { createStackRedraw } from './stack/redraw';
import { StackSettingsStore } from './stack/settingsStore';
import { createFrequencyAxisControls } from './ui/frequencyAxisControls';
import { keyPressOf, shortcutAction } from './ui/keyboard';
import { RecordControl } from './ui/recordControl';
import { createSettingsControls } from './ui/settingsControls';
import { StackView } from './ui/stackView';
import { attachWheelZoom, createZoomControls, createZoomScrollbar } from './ui/zoomControls';
import { AnalysisClient } from './worker/analysisClient';
import { WebAudioOutput } from './playback/webAudioOutput';

/** Wires the page together: Stack header, the Stack of Tracks, shortcuts. */
export function createApp(root: HTMLElement): void {
  const store = new StackSettingsStore();
  const client = new AnalysisClient();
  const stack = new Stack();
  const stackView = new StackView(stack, () => store.settings, new WebAudioOutput());

  root.innerHTML = '';
  const header = document.createElement('header');
  header.className = 'stack-header';
  const status = document.createElement('span');
  status.className = 'status';
  status.setAttribute('role', 'status');
  const recordControl = new RecordControl({
    stack,
    stackView,
    client,
    settings: () => store.settings,
    status: (message) => { status.textContent = message; },
  });
  header.append(recordControl.button, ...createSettingsControls(store), createFrequencyAxisControls(store), createZoomControls(stackView), status);
  root.append(header, stackView.element, createZoomScrollbar(stackView.zoom));
  attachWheelZoom(stackView.element, stackView.zoom);
  store.subscribe(({ settings }) => stackView.zoom.setTimeSpan(settings.timeSpanS)); // zoom stays inside the Time Span

  // Stack settings are locked while any Track records (SPEC §2).
  stack.subscribe((e) => {
    if (e.type === 'recording-changed') store.setLocked(e.recordingId !== null);
  });

  // A settings change redraws every Track (re-analysing stored audio if needed).
  const redraw = createStackRedraw((recording, analysis) => {
    const job = client.start(recording.sampleRate, analysis);
    job.push(recording.samples.slice()); // the worker takes the buffer; keep the stored audio
    return job.finish();
  });
  store.subscribe((change) => {
    redraw(change, stackView.redrawableTracks()).catch((err) => {
      status.textContent = `Redraw failed: ${(err as Error).message}`;
    });
  });

  document.addEventListener('keydown', (event) => {
    const action = shortcutAction(keyPressOf(event));
    if (action === 'record-new-track' && !recordControl.isRecording) {
      event.preventDefault();
      recordControl.toggle();
    } else if (action === 'stop') {
      event.preventDefault();
      if (recordControl.isRecording) recordControl.stop();
      else stackView.stopPlayback();
    } else if (action === 'play-pause-selected') {
      event.preventDefault(); // no page scroll, no click on a focused button
      const selected = stack.selectedTrack;
      if (selected && !recordControl.isRecording) stackView.playback(selected.id)?.toggle();
    }
  });
}
