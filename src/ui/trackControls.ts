import { derivedTrackCount } from '../stack/derivedTrack';
import type { Stack, TrackId } from '../stack/stack';
import { deleteTrackPrompt } from '../stack/trackManagement';
import { exportTrackWav } from './stackExport';
import { TrackNameField } from './trackNameField';
import type { TrackReorder } from './trackReorder';
import type { TrackView } from './trackView';

/**
 * One Track's own controls: the bar above its Spectrogram (reorder grip,
 * name field, X button that deletes it after confirmation) and the Export
 * WAV button placed in `exportSlot`.
 */
export class TrackControls {
  private readonly name: TrackNameField;
  private readonly deleteButton: HTMLButtonElement;
  private readonly exportButton: HTMLButtonElement;

  constructor(
    private readonly stack: Stack,
    private readonly id: TrackId,
    name: string,
    view: TrackView,
    exportSlot: HTMLElement,
    reorder: TrackReorder,
    private readonly confirm: (question: string) => boolean,
  ) {
    this.name = new TrackNameField(name, (value) => stack.rename(id, value));
    view.nameElement.replaceChildren(this.name.element);
    this.deleteButton = this.createDeleteButton();
    const bar = document.createElement('div');
    bar.className = 'track-bar';
    view.nameElement.before(bar);
    bar.append(reorder.createGrip(id), view.nameElement, this.deleteButton);
    this.exportButton = this.createExportButton();
    exportSlot.append(this.exportButton);
    this.setHasRecording(!!stack.track(id)?.recording);
  }

  setName(name: string): void {
    this.name.setName(name);
  }

  /** Focus the name field with the name selected. */
  editName(): void {
    this.name.edit();
  }

  /** Export WAV needs a Recording. */
  setHasRecording(hasRecording: boolean): void {
    this.exportButton.disabled = !hasRecording;
  }

  /** The Stack refuses to delete the Track being recorded. */
  setRecording(recording: boolean): void {
    this.deleteButton.disabled = recording;
  }

  /** The X button that deletes this Track, after confirmation (SPEC §1). */
  private createDeleteButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track-delete';
    button.textContent = '×';
    button.title = 'Delete this Track';
    button.setAttribute('aria-label', 'Delete Track');
    button.addEventListener('click', (e) => {
      e.stopPropagation(); // deleting a Track does not select it
      const track = this.stack.track(this.id);
      if (!track) return;
      const prompt = deleteTrackPrompt({ name: track.name, derivedCount: derivedTrackCount(this.stack.tracks, track) });
      if (this.confirm(prompt)) this.stack.remove(this.id);
    });
    return button;
  }

  /** Export Track (SPEC §8): saves the Track's Recording as WAV. */
  private createExportButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'export-track';
    button.textContent = 'Export WAV';
    button.addEventListener('click', () => {
      const track = this.stack.track(this.id);
      if (track?.recording) exportTrackWav(track.name, track.recording);
    });
    return button;
  }
}
