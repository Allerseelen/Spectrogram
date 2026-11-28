import { Stack } from './stack/stack';
import { createStackRedraw, type AnalyzeRecording } from './stack/redraw';
import { StackSettingsStore } from './stack/settingsStore';
import { holdNewTrack, holdRecording } from './stack/timeSpan';
import { warnBeforeClose } from './ui/closeWarning';
import { ImportControl } from './ui/importControl';
import { createFrequencyAxisControls } from './ui/frequencyAxisControls';
import { createExportStackButton } from './ui/exportStackButton';
import { createStackFileControls } from './ui/stackFileControls';
import { createF0ContourToggle } from './ui/f0ContourToggle';
import { keyPressOf, shortcutAction } from './ui/keyboard';
import { RecordControl } from './ui/recordControl';
import { createPlayStackControl } from './ui/playStackControl';
import { createSettingsControls } from './ui/settingsControls';
import { createStackSizeWarning } from './ui/stackSizeWarning';
import { StackView } from './ui/stackView';
import { createTimeSpanControls } from './ui/timeSpanControls';
import { attachWheelZoom, createZoomControls, createZoomScrollbar } from './ui/zoomControls';
import { AnalysisClient } from './worker/analysisClient';
import { WebAudioOutput } from './playback/webAudioOutput';
import { ModulationPreview } from './playback/modulationPreview';
import { ModulationPanel } from './ui/modulationPanel';
import { ModulationClient } from './worker/modulationClient';
import { createApplyModulation } from './ui/applyModulation';
import type { Recording } from './audio/recorder';
import type { ModulationParams } from './modulation/modulate';

/** Wires the page together: Stack header, the Stack of Tracks, shortcuts. */
export function createApp(root: HTMLElement): void {
  const store = new StackSettingsStore();
  const client = new AnalysisClient();
  const stack = new Stack();
  const output = new WebAudioOutput();
  // Open the audio device while the page is idle, not on the first Play or Preview.
  if ('requestIdleCallback' in window) window.requestIdleCallback(() => output.prepare());
  else setTimeout(() => output.prepare(), 0);
  const modulation = new ModulationClient();
  // The F0 contour uses PSOLA's own pitch tracker and its per-Recording cache (SPEC §10).
  const stackView = new StackView(
    stack, () => store.settings, output,
    (recording, f0ShiftCents) => modulation.analyse(recording, f0ShiftCents).then((a) => a.pitch),
  );
  // Analyse a stored Recording in the worker (imports, Derived Tracks and settings redraws).
  const analyze: AnalyzeRecording = (recording, analysis) => {
    const job = client.start(recording.sampleRate, analysis);
    job.push(recording.samples.slice()); // the worker takes the buffer; keep the stored audio
    return job.finish();
  };
  const modulate = (recording: Recording, params: ModulationParams) => modulation.modulate(recording, params);
  const modulationPanel = new ModulationPanel(
    stack,
    new ModulationPreview(output, modulate),
    () => stackView.stopPlayback(),
    createApplyModulation({ stack, stackView, analyze, settings: () => store.settings, modulate }),
  );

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
    recorded: (recording) => holdNewTrack(store, recording),
    status: (message) => { status.textContent = message; },
  });
  const importControl = new ImportControl({
    stack,
    stackView,
    analyze,
    settings: () => store.settings,
    imported: (recording) => holdNewTrack(store, recording), // a new Track widens a fitted Time Span (SPEC §3)
    status: (message) => { status.textContent = message; },
  });
  const exportStack = createExportStackButton(stack, stackView, (message) => { status.textContent = message; });
  header.append(
    ...recordControl.elements,
    createPlayStackControl(stack, stackView.stackPlayback),
    ...importControl.elements,
    ...createSettingsControls(store),
    createFrequencyAxisControls(store),
    createF0ContourToggle(store),
    createTimeSpanControls(store, stack),
    createZoomControls(stackView),
    exportStack,
    ...createStackFileControls({ stack, store, stackView, analyze, status: (message) => { status.textContent = message; } }),
    status,
  );
  root.append(header, createStackSizeWarning(stack), modulationPanel.element, stackView.element, createZoomScrollbar(stackView.zoom));
  attachWheelZoom(stackView.element, stackView.zoom);
  store.subscribe(({ settings }) => stackView.zoom.setTimeSpan(settings.timeSpanS)); // zoom stays inside the Time Span
  warnBeforeClose(window, () => stack.tracks.length);

  // Stack settings are locked while any Track records (SPEC §2). A fitted
  // Time Span first widens to the recording limit so live drawing stays on the axis.
  stack.subscribe((e) => {
    if (e.type !== 'recording-changed') return;
    if (e.recordingId !== null) holdRecording(store);
    store.setLocked(e.recordingId !== null);
  });

  // A settings change redraws every Track (re-analysing stored audio if needed).
  const redraw = createStackRedraw(analyze);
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
      else { stackView.stopPlayback(); modulationPanel.stop(); }
    } else if (action === 'play-pause-selected') {
      event.preventDefault(); // no page scroll, no click on a focused button
      spaceTaken = true;
      const selected = stack.selectedTrack;
      if (selected && !recordControl.isRecording) stackView.playback(selected.id)?.toggle();
    } else if (action === 'play-stack') {
      event.preventDefault();
      spaceTaken = true;
      if (!recordControl.isRecording) stackView.stackPlayback.toggle();
    }
  });
  // A focused button or checkbox acts on Space at keyup: swallow that keyup
  // too, so a Space shortcut does not also click the focused control.
  let spaceTaken = false;
  document.addEventListener('keyup', (event) => {
    if (event.key !== ' ' || !spaceTaken) return;
    spaceTaken = false;
    event.preventDefault();
  });
}
