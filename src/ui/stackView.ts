import type { Spectrogram } from '../dsp/spectrogram';
import type { RedrawableTrack } from '../stack/redraw';
import type { Stack, StackEvent, TrackId } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import type { Recording } from '../audio/recorder';
import type { AudioOutput } from '../playback/audioOutput';
import { StackPlayback } from '../playback/stackPlayback';
import { TrackPlayback } from '../playback/trackPlayback';
import { deleteTrackPrompt } from '../stack/trackManagement';
import { derivedTrackCount } from '../stack/derivedTrack';
import type { Region } from '../playback/region';
import { TimeZoom } from '../stack/timeZoom';
import { TrackContour, type MeasureF0 } from '../stack/trackContour';
import { exportTrackWav, type TrackImage } from './stackExport';
import { TrackNameField } from './trackNameField';
import { TrackHoverView } from './trackHoverView';
import { TrackPlaybackView } from './trackPlaybackView';
import { TrackReorder } from './trackReorder';
import { TrackView } from './trackView';

interface TrackEntry {
  readonly id: TrackId;
  readonly view: TrackView;
  readonly name: TrackNameField;
  readonly playback: TrackPlayback;
  readonly playbackView: TrackPlaybackView;
  readonly deleteButton: HTMLButtonElement;
  readonly exportButton: HTMLButtonElement;
  readonly hover: TrackHoverView;
  /** The Track's F0 contour, measured from its own Recording (SPEC §10). */
  readonly contour: TrackContour;
  /** The Recording `playback` holds, to spot when the Track's Recording changes. */
  recording: Recording | null;
}

/**
 * The Stack on screen: one TrackView per Track, top to bottom, all drawn on
 * the same Time Span so the time axes line up. Mirrors the Stack model via
 * its events; clicking a Track selects it, clicking its name renames it,
 * its grip reorders it and its X button deletes it.
 */
export class StackView {
  readonly element: HTMLElement;
  /** Play Stack: every Track top to bottom (SPEC §6). */
  readonly stackPlayback: StackPlayback;
  /** The time every Track shows (SPEC §4); zooming redraws them all. */
  readonly zoom: TimeZoom;
  private readonly entries = new Map<TrackId, TrackEntry>();
  private readonly reorder: TrackReorder;
  private readonly regionListeners = new Set<() => void>();

  /**
   * `settings` reads the current Stack settings (for Tracks added later);
   * `output` plays every Track's audio; `measureF0` measures a Recording's F0
   * for the contour overlay; `confirm` asks before a Track is deleted.
   */
  constructor(
    private readonly stack: Stack,
    private readonly settings: () => StackSettings,
    private readonly output: AudioOutput,
    private readonly measureF0: MeasureF0,
    private readonly confirm: (question: string) => boolean,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'stack';
    this.stackPlayback = new StackPlayback(() =>
      stack.tracks.flatMap((track) => this.entries.get(track.id)?.playback ?? []),
    );
    this.stackPlayback.onChange(() => this.showStackPlaybackTrack());
    this.reorder = new TrackReorder(stack, () =>
      stack.tracks.flatMap((t) => this.entries.get(t.id)?.view.element ?? []));
    this.zoom = new TimeZoom(settings().timeSpanS);
    this.zoom.subscribe(() => {
      for (const { view, playbackView, hover } of this.entries.values()) {
        view.requestDraw();
        playbackView.refresh();
        hover.refresh();
      }
    });
    for (const [index, track] of stack.tracks.entries()) this.add(track.id, track.name, index);
    stack.subscribe((e) => this.onEvent(e));
  }

  /** The view for a Track, e.g. to show a Spectrogram as it arrives. */
  trackView(id: TrackId): TrackView | null {
    return this.entries.get(id)?.view ?? null;
  }

  /** A Track's Play / Pause / Stop, playhead and Region. */
  playback(id: TrackId): TrackPlayback | null {
    return this.entries.get(id)?.playback ?? null;
  }

  /** The Selected Track's Region, for Zoom to Region. */
  selectedRegion(): Region | null {
    const id = this.stack.selectedTrack?.id;
    return id === undefined ? null : this.entries.get(id)?.playback.region ?? null;
  }

  /** Call `listener` whenever the Selected Track or any Track's playback (and Region) may have changed. */
  onRegionChange(listener: () => void): () => void {
    this.regionListeners.add(listener);
    return () => this.regionListeners.delete(listener);
  }

  /** Stop Play Stack and every Track's playback (Esc). */
  stopPlayback(): void {
    this.stackPlayback.stop();
    for (const { playback } of this.entries.values()) playback.stop();
  }

  /** Focus a Track's name field with the name selected (after recording stops). */
  editName(id: TrackId): void {
    this.entries.get(id)?.name.edit();
  }

  /** Every Track's name and Spectrogram with axes, top to bottom (Export Stack PNG). */
  trackImages(): TrackImage[] {
    return this.stack.tracks.flatMap((track) => {
      const entry = this.entries.get(track.id);
      return entry ? [{ name: track.name, canvas: entry.view.image }] : [];
    });
  }

  /** Every Track, top to bottom, as the settings redraw needs it (see stack/redraw.ts). */
  redrawableTracks(): RedrawableTrack[] {
    const stack = this.stack;
    return stack.tracks.flatMap((track) => {
      const entry = this.entries.get(track.id);
      if (!entry) return [];
      const { view, playbackView, hover } = entry;
      return [{
        get recording() { return stack.track(track.id)?.recording ?? null; },
        setSettings: (s: StackSettings) => {
          view.setSettings(s);
          this.updateContour(entry, s.showF0Contour);
          playbackView.refresh();
          hover.refresh();
        },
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
      case 'track-changed': {
        const entry = this.entries.get(e.track.id);
        if (!entry) break;
        entry.name.setName(e.track.name);
        if (entry.recording !== e.track.recording) {
          entry.recording = e.track.recording;
          entry.playback.setRecording(e.track.recording);
          entry.exportButton.disabled = e.track.recording === null;
          this.updateContour(entry);
        }
        break;
      }
      case 'track-removed':
        this.entries.get(e.trackId)?.playback.stop();
        this.entries.get(e.trackId)?.view.element.remove();
        this.entries.delete(e.trackId);
        break;
      case 'track-moved': {
        const element = this.entries.get(e.trackId)?.view.element;
        if (!element) break;
        const others = [...this.element.children].filter((c) => c !== element);
        this.element.insertBefore(element, others[e.index] ?? null);
        break;
      }
      case 'recording-changed':
        if (e.recordingId !== null) this.stopPlayback(); // keep playback out of the microphone
        // A new Recording draws from t = 0 across the whole Time Span, which stays put while recording.
        this.zoom.setLocked(e.recordingId !== null);
        this.refreshStates();
        break;
      case 'selected-track-changed':
        this.refreshStates();
        this.notifyRegionChange();
        break;
    }
  }

  private add(id: TrackId, name: string, index: number): void {
    const view = new TrackView(name, this.settings(), () => this.zoom.view);
    const field = new TrackNameField(name, (value) => this.stack.rename(id, value));
    view.nameElement.replaceChildren(field.element);
    const deleteButton = this.createDeleteButton(id);
    const bar = document.createElement('div');
    bar.className = 'track-bar';
    view.nameElement.before(bar);
    bar.append(this.reorder.createGrip(id), view.nameElement, deleteButton);
    view.element.addEventListener('click', () => this.stack.select(id));
    const recording = this.stack.track(id)?.recording ?? null;
    const playback = new TrackPlayback(this.output);
    playback.setRecording(recording);
    // One Track sounds at a time: starting one pauses the others.
    playback.onChange(() => {
      this.notifyRegionChange();
      if (playback.state !== 'playing') return;
      for (const other of this.entries.values()) if (other.playback !== playback) other.playback.pause();
    });
    const playbackView = new TrackPlaybackView(playback, view);
    const exportButton = this.createExportButton(id, recording === null);
    playbackView.controls.append(exportButton);
    // Over the playback overlay; hovering any Track moves the crosshair on every Track (SPEC §7).
    const hover = new TrackHoverView(view, (timeS) => this.setCrosshair(timeS));
    const contour = new TrackContour(this.measureF0, () => view.setPitch(contour.pitch));
    const entry: TrackEntry = { id, view, name: field, playback, playbackView, deleteButton, exportButton, hover, contour, recording };
    this.entries.set(id, entry);
    this.updateContour(entry);
    this.element.insertBefore(view.element, this.element.children[index] ?? null);
    this.refreshStates();
  }

  /** Measure, show or hide the Track's F0 contour after its Recording or the toggle changed. */
  private updateContour(entry: TrackEntry, shown = this.settings().showF0Contour): void {
    entry.contour.update(entry.recording, shown, this.stack.track(entry.id)?.derivation?.params.f0ShiftCents ?? 0);
    entry.view.setPitch(entry.contour.pitch);
  }

  /** The X button that deletes this Track, after confirmation (SPEC §1). */
  private createDeleteButton(id: TrackId): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track-delete';
    button.textContent = '×';
    button.title = 'Delete this Track';
    button.setAttribute('aria-label', 'Delete Track');
    button.addEventListener('click', (e) => {
      e.stopPropagation(); // deleting a Track does not select it
      const track = this.stack.track(id);
      if (!track) return;
      const prompt = deleteTrackPrompt({ name: track.name, derivedCount: derivedTrackCount(this.stack.tracks, track) });
      if (this.confirm(prompt)) this.stack.remove(id);
    });
    return button;
  }

  private notifyRegionChange(): void {
    for (const listener of this.regionListeners) listener();
  }

  private setCrosshair(timeS: number | null): void {
    for (const { hover } of this.entries.values()) hover.setCrosshair(timeS);
  }

  /** Keep the Track Play Stack is playing in view. */
  private showStackPlaybackTrack(): void {
    const current = this.stackPlayback.current;
    for (const { view, playback } of this.entries.values()) {
      if (playback === current) view.element.scrollIntoView({ block: 'nearest' });
    }
  }

  /** Export Track (SPEC §8): saves the Track's Recording as WAV. */
  private createExportButton(id: TrackId, disabled: boolean): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'export-track';
    button.textContent = 'Export WAV';
    button.disabled = disabled;
    button.addEventListener('click', () => {
      const track = this.stack.track(id);
      if (track?.recording) exportTrackWav(track.name, track.recording);
    });
    return button;
  }

  private refreshStates(): void {
    const recordingId = this.stack.recordingTrack?.id ?? null;
    for (const [id, { view, deleteButton }] of this.entries) {
      deleteButton.disabled = id === recordingId; // the Stack refuses to delete the Track being recorded
      const selected = this.stack.isSelected(id);
      view.element.classList.toggle('selected', selected);
      view.element.classList.toggle('recording', id === recordingId);
      view.element.setAttribute('aria-current', selected ? 'true' : 'false');
    }
  }
}
