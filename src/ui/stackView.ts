import type { Spectrogram } from '../dsp/spectrogram';
import type { RedrawableTrack } from '../stack/redraw';
import type { Stack, StackEvent, TrackId } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import { TrackNameField } from './trackNameField';
import { TrackView } from './trackView';

interface TrackEntry {
  readonly view: TrackView;
  readonly name: TrackNameField;
}

/**
 * The Stack on screen: one TrackView per Track, top to bottom, all drawn on
 * the same Time Span so the time axes line up. Mirrors the Stack model via
 * its events; clicking a Track selects it, clicking its name renames it.
 */
export class StackView {
  readonly element: HTMLElement;
  private readonly entries = new Map<TrackId, TrackEntry>();

  /** `settings` reads the current Stack settings (for Tracks added later). */
  constructor(private readonly stack: Stack, private readonly settings: () => StackSettings) {
    this.element = document.createElement('div');
    this.element.className = 'stack';
    for (const [index, track] of stack.tracks.entries()) this.add(track.id, track.name, index);
    stack.subscribe((e) => this.onEvent(e));
  }

  /** The view for a Track, e.g. to show a Spectrogram as it arrives. */
  trackView(id: TrackId): TrackView | null {
    return this.entries.get(id)?.view ?? null;
  }

  /** Focus a Track's name field with the name selected (after recording stops). */
  editName(id: TrackId): void {
    this.entries.get(id)?.name.edit();
  }

  /** Every Track, top to bottom, as the settings redraw needs it (see stack/redraw.ts). */
  redrawableTracks(): RedrawableTrack[] {
    const stack = this.stack;
    return stack.tracks.flatMap((track) => {
      const view = this.entries.get(track.id)?.view;
      if (!view) return [];
      return [{
        get recording() { return stack.track(track.id)?.recording ?? null; },
        setSettings: (s: StackSettings) => view.setSettings(s),
        setSpectrogram: (spec: Spectrogram | null) => view.setSpectrogram(spec),
      }];
    });
  }

  private onEvent(e: StackEvent): void {
    switch (e.type) {
      case 'track-added':
        this.add(e.track.id, e.track.name, e.index);
        this.entries.get(e.track.id)!.view.element.scrollIntoView({ block: 'nearest' });
        break;
      case 'track-changed':
        this.entries.get(e.track.id)?.name.setName(e.track.name);
        break;
      case 'track-removed':
        this.entries.get(e.trackId)?.view.element.remove();
        this.entries.delete(e.trackId);
        break;
      case 'selection-changed':
      case 'recording-changed':
        this.refreshStates();
        break;
    }
  }

  private add(id: TrackId, name: string, index: number): void {
    const view = new TrackView(name, this.settings());
    const field = new TrackNameField(name, (value) => this.stack.rename(id, value));
    view.nameElement.replaceChildren(field.element);
    view.element.addEventListener('click', () => this.stack.select(id));
    this.entries.set(id, { view, name: field });
    this.element.insertBefore(view.element, this.element.children[index] ?? null);
    this.refreshStates();
  }

  private refreshStates(): void {
    const recordingId = this.stack.recordingTrack?.id ?? null;
    for (const [id, { view }] of this.entries) {
      const selected = this.stack.isSelected(id);
      view.element.classList.toggle('selected', selected);
      view.element.classList.toggle('recording', id === recordingId);
      view.element.setAttribute('aria-current', selected ? 'true' : 'false');
    }
  }
}
