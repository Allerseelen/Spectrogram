import { decodeWithBrowser } from '../audio/browserDecoder';
import { ImportError, importAudioFile } from '../audio/importAudio';
import { durationS, type Recording } from '../audio/recording';
import { analyzeAndShow, type StackContext } from './stackContext';

/**
 * The "Import file" button (SPEC §8): pick a WAV or MP3 and it becomes a new
 * Track at the bottom of the Stack, named after the file. Problems show as a
 * plain message in the status line.
 */
export class ImportControl {
  readonly button: HTMLButtonElement;
  private readonly input: HTMLInputElement;

  constructor(
    private readonly options: StackContext & {
      /** Called with each imported Recording once its Track is in the Stack. */
      imported: (recording: Recording) => void;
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
    const { stack, imported: onImported, status } = this.options;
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
    const seconds = durationS(recording).toFixed(2);
    status(imported.truncatedFromS === null
      ? `Imported "${file.name}": ${seconds} s at ${recording.sampleRate} Hz`
      : `Imported the first ${seconds} s of "${file.name}" (${imported.truncatedFromS.toFixed(1)} s long)`);

    try {
      await analyzeAndShow(this.options, track.id, recording);
    } catch (err) {
      status(`Could not analyze "${file.name}": ${(err as Error).message}`);
    }
  }
}
