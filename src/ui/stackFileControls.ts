import type { AnalyzeRecording } from '../stack/redraw';
import { sameValue, type StackSettingsStore } from '../stack/settingsStore';
import type { Stack } from '../stack/stack';
import {
  STACK_FILE_EXTENSION, StackFileError, encodeStackFile, parseStackFile, stackSnapshot,
} from '../stack/stackFile';
import { download, downloadFileName } from './download';
import type { StackView } from './stackView';

/**
 * "Save Stack" and "Load Stack" in the Stack header (SPEC §11). Both are
 * disabled while a Track records. A file that cannot be loaded shows a
 * plain message in the status line and leaves the current Stack untouched.
 */
export function createStackFileControls(options: {
  stack: Stack;
  store: StackSettingsStore;
  stackView: StackView;
  analyze: AnalyzeRecording;
  status: (message: string) => void;
}): HTMLElement[] {
  const { stack, store, stackView, analyze, status } = options;

  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'save-stack';
  save.textContent = 'Save Stack';
  save.title = 'Save every Track, its name and the Stack settings to one file';
  save.addEventListener('click', () => {
    const file = encodeStackFile(stackSnapshot(stack, store.settings));
    download(new Blob([file], { type: 'application/octet-stream' }), downloadFileName('Stack', STACK_FILE_EXTENSION));
  });

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = `.${STACK_FILE_EXTENSION}`;
  input.hidden = true;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = ''; // picking the same file again still fires `change`
    if (file) void loadFile(file);
  });

  const load = document.createElement('button');
  load.type = 'button';
  load.className = 'load-stack';
  load.textContent = 'Load Stack';
  load.title = 'Replace the Stack with one saved earlier';
  load.addEventListener('click', () => input.click());

  const refresh = () => {
    const recording = stack.recordingTrack !== null;
    save.disabled = recording || stack.tracks.length === 0;
    load.disabled = recording;
  };
  refresh();
  stack.subscribe(refresh);

  async function loadFile(file: File): Promise<void> {
    let saved;
    try {
      saved = parseStackFile(await file.arrayBuffer());
    } catch (err) {
      const reason = err instanceof StackFileError ? err.message : 'The file could not be read.';
      status(`Could not load "${file.name}". ${reason}`);
      return;
    }
    if (stack.recordingTrack !== null) {
      status(`Could not load "${file.name}" while a Track is recording.`);
      return;
    }
    if (stack.tracks.length > 0 && !window.confirm(`Replace the current Stack with "${file.name}"? Tracks not saved will be lost.`)) {
      return;
    }

    stackView.stopPlayback();
    // When the analysis settings change, the Stack redraw re-analyses every loaded Track.
    const redrawAnalyses = !sameValue(store.settings.analysis, saved.settings.analysis);
    stack.restore(saved.tracks, saved.selectedIndex);
    store.update(saved.settings);
    const count = saved.tracks.length;
    status(`Loaded "${file.name}": ${count} Track${count === 1 ? '' : 's'}`);
    if (redrawAnalyses) return;

    const analysis = store.settings.analysis;
    await Promise.all(stack.tracks.map(async (track) => {
      const recording = track.recording;
      if (!recording) return;
      try {
        const spectrogram = await analyze(recording, analysis);
        if (sameValue(store.settings.analysis, analysis) && stack.track(track.id)?.recording === recording) {
          stackView.trackView(track.id)?.setSpectrogram(spectrogram);
        }
      } catch (err) {
        status(`Could not analyse "${track.name}": ${(err as Error).message}`);
      }
    }));
  }

  return [save, load, input];
}
