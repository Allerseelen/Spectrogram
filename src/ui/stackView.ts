import type { Spectrogram } from '../dsp/spectrogram';
import type { RedrawableTrack } from '../stack/redraw';
import type { Stack, StackEvent, TrackId } from '../stack/stack';
import type { StackSettings } from '../stack/stackSettings';
import type { Recording } from '../audio/recorder';
import type { AudioOutput } from '../playback/audioOutput';
import { TrackPlayback } from '../playback/trackPlayback';
import type { Region } from '../playback/region';
import { TimeZoom } from '../stack/timeZoom';
import { exportTrackWav, type TrackImage } from './stackExport';
import { TrackNameField } from './trackNameField';
import { TrackHoverView } from './trackHoverView';
import { TrackPlaybackView } from './trackPlaybackView';
import { TrackView } from './trackView';

interface TrackEntry {
  readonly view: TrackView;
  readonly name: TrackNameField;
  readonly playback: TrackPlayback;
  readonly playbackView: TrackPlaybackView;
  readonly exportButton: HTMLButtonElement;
  readonly hover: TrackHoverView;
  /** The Recording `playback` holds, to spot when the Track's Recording changes. */
  recording: Recording | null;
}

/**
 * The Stack on screen: one TrackView per Track, top to bottom, all drawn on
 * the same Time Span so the time axes line up. Mirrors the Stack model via
 * its events; clicking a Track selects it, clicking its name renames it.
 */
export class StackView {
  readonly element: HTMLElement;
  /** The time every Track shows (SPEC §4); zooming redraws them all. */
  readonly zoom: TimeZoom;
  private readonly entries = new Map<TrackId, TrackEntry>();
  private readonly regionListeners = new Set<() => void>();

  /**
   * `settings` reads the current Stack settings (for Tracks added later);
   * `output` plays every Track's audio.
   */
  constructor(
    private readonly stack: Stack,
    private readonly settings: () => StackSettings,
    private readonly output: AudioOutput,
  ) {
    this.element = document.createElement('div');
    this.element.className = 'stack';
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

  /** Stop every Track's playback (Esc). */
  stopPlayback(): void {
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
        setSettings: (s: StackSettings) => { view.setSettings(s); playbackView.refresh(); hover.refresh(); },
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
        }
        break;
      }
      case 'track-removed':
        this.entries.get(e.trackId)?.playback.stop();
        this.entries.get(e.trackId)?.view.element.remove();
        this.entries.delete(e.trackId);
        break;
      case 'recording-changed':
        if (e.recordingId !== null) {
          this.stopPlayback(); // keep playback out of the microphone
          this.zoom.reset(); // a new Recording draws from t = 0 across the whole Time Span
        }
        this.refreshStates();
        break;
      case 'selection-changed':
        this.refreshStates();
        this.notifyRegionChange();
        break;
    }
  }

  private add(id: TrackId, name: string, index: number): void {
    const view = new TrackView(name, this.settings(), () => this.zoom.view);
    const field = new TrackNameField(name, (value) => this.stack.rename(id, value));
    view.nameElement.replaceChildren(field.element);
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
    this.entries.set(id, { view, name: field, playback, playbackView, exportButton, hover, recording });
    this.element.insertBefore(view.element, this.element.children[index] ?? null);
    this.refreshStates();
  }

  private notifyRegionChange(): void {
    for (const listener of this.regionListeners) listener();
  }

  private setCrosshair(timeS: number | null): void {
    for (const { hover } of this.entries.values()) hover.setCrosshair(timeS);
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
    for (const [id, { view }] of this.entries) {
      const selected = this.stack.isSelected(id);
      view.element.classList.toggle('selected', selected);
      view.element.classList.toggle('recording', id === recordingId);
      view.element.setAttribute('aria-current', selected ? 'true' : 'false');
    }
  }
}
