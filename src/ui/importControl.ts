import { decodeWithBrowser } from '../audio/browserDecoder';
import { ImportError, importAudioFile } from '../audio/importAudio';
import type { Recording } from '../audio/recorder';
import type { AnalyzeRecording } from '../stack/redraw';
import { sameValue } from '../stack/settingsStore';
import type { Stack } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import type { StackView } from './stackView';

/**
 * The "Import file" button (SPEC §8): pick a WAV or MP3 and it becomes a new
 * Track at the bottom of the Stack, named after the file. Problems show as a
 * plain message in the status line.
 */
export class ImportControl {
  readonly button: HTMLButtonElement;
  private readonly input: HTMLInputElement;

  constructor(
    private readonly options: {
      stack: Stack;
      stackView: StackView;
      analyze: AnalyzeRecording;
      settings: () => StackSettings;
      /** Called with each imported Recording once its Track is in the Stack. */
      imported: (recording: Recording) => void;
      status: (message: string) => void;
    },
  ) {
    this.input = document.createElement('input');
    this.input.type = 'file';
    this.input.accept = '.wav,.mp3,audio/wav,audio/x-wav,audio/mpeg';
    this.input.hidden = true;
    this.input.addEventListener('change', () => {
      const file = this.input.files?.[0];
      this.input.value = ''; // picking the same file again still fires `change`
      if (file) void this.importFile(file);
    });

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'import-button';
    this.button.textContent = 'Import file';
    this.button.title = 'Import a WAV or MP3 file as a new Track';
    this.button.addEventListener('click', () => this.input.click());
  }

  /** Elements to place in the header. */
  get elements(): HTMLElement[] {
    return [this.button, this.input];
  }

  private async importFile(file: File): Promise<void> {
    const { stack, stackView, analyze, settings, imported: onImported, status } = this.options;
    status(`Importing "${file.name}"…`);
    let imported;
    try {
      imported = await importAudioFile(file.name, await file.arrayBuffer(), decodeWithBrowser);
    } catch (err) {
      status(err instanceof ImportError ? err.message : `Could not import "${file.name}": the file could not be read.`);
      return;
    }
    const { recording } = imported;
    const track = stack.addTrack(imported.name, recording);
    onImported(recording);
    const seconds = (recording.samples.length / recording.sampleRate).toFixed(2);
    status(imported.truncatedFromS === null
      ? `Imported "${file.name}": ${seconds} s at ${recording.sampleRate} Hz`
      : `Imported the first ${seconds} s of "${file.name}" (${imported.truncatedFromS.toFixed(1)} s long)`);

    const analysis = settings().analysis;
    try {
      const spectrogram = await analyze(recording, analysis);
      // If the analysis settings changed meanwhile, the Stack redraw has re-analysed this Track.
      if (sameValue(settings().analysis, analysis) && stack.track(track.id)?.recording === recording) {
        stackView.trackView(track.id)?.setSpectrogram(spectrogram);
      }
    } catch (err) {
      status(`Could not analyse "${file.name}": ${(err as Error).message}`);
    }
  }
}
