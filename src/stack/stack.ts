import type { Recording } from '../audio/recorder';
import { derivedTrackName, type Derivation } from './derivedTrack';

export type TrackId = number;

/** One Track in the Stack. Immutable snapshot: the Stack replaces it on every change. */
export interface Track {
  readonly id: TrackId;
  readonly name: string;
  /** Null while the Track is being recorded (or before any audio). */
  readonly recording: Recording | null;
  /** Set on a Derived Track: its original Recording and slider values. */
  readonly derivation?: Derivation;
}

/** What changed in the Stack. Listeners run synchronously, in this order per action. */
export type StackEvent =
  | { readonly type: 'track-added'; readonly track: Track; readonly index: number }
  | { readonly type: 'track-changed'; readonly track: Track }
  | { readonly type: 'track-removed'; readonly trackId: TrackId }
  /** The Track now sits at `index` in the new order (0 = top). */
  | { readonly type: 'track-moved'; readonly trackId: TrackId; readonly index: number }
  | { readonly type: 'selected-track-changed'; readonly selectedId: TrackId | null }
  | { readonly type: 'recording-changed'; readonly recordingId: TrackId | null };

export type StackListener = (event: StackEvent) => void;

/**
 * The Stack: ordered Tracks, the Selected Track and the Track being
 * recorded. DOM-free; views subscribe to its events. Spectrograms are
 * derived from Recordings plus Stack settings and live in the views.
 */
export class Stack {
  private list: Track[] = [];
  private nextId: TrackId = 1;
  private recordingId: TrackId | null = null;
  /** While re-recording an existing Track: the Recording it held, restored if abandoned. */
  private replacedRecording: { readonly recording: Recording | null } | null = null;
  private selectedId: TrackId | null = null;
  private readonly listeners = new Set<StackListener>();

  /** Tracks top to bottom. */
  get tracks(): readonly Track[] {
    return this.list;
  }

  track(id: TrackId): Track | null {
    return this.find(id);
  }

  /** The Track being recorded, if any. Stack settings are locked while this is set. */
  get recordingTrack(): Track | null {
    return this.find(this.recordingId);
  }

  get selectedTrack(): Track | null {
    return this.find(this.selectedId);
  }

  isSelected(id: TrackId): boolean {
    return this.selectedId === id;
  }

  /** Listen for changes. Returns an unsubscribe function. */
  subscribe(listener: StackListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Make `id` the Selected Track (null clears). Unknown ids are ignored. */
  select(id: TrackId | null): void {
    if (id !== null && !this.find(id)) return;
    this.setSelected(id);
  }

  /**
   * Append a Track at the bottom named "Track N", make it the Selected Track
   * and mark it as recording. Only one Track records at a time.
   */
  startRecordingNewTrack(): Track {
    if (this.recordingId !== null) throw new Error('A Track is already recording');
    const track: Track = {
      id: this.nextId++,
      name: defaultTrackName(this.list.map((t) => t.name)),
      recording: null,
    };
    this.append(track);
    this.setRecording(track.id);
    return track;
  }

  /**
   * Append a Track that already has its Recording (an imported file) at the
   * bottom and make it the Selected Track. A blank name falls back to
   * "Track N". Does not affect a Track that is recording.
   */
  addTrack(name: string, recording: Recording): Track {
    const trimmed = name.trim();
    const track: Track = {
      id: this.nextId++,
      name: trimmed === '' ? defaultTrackName(this.list.map((t) => t.name)) : trimmed,
      recording,
    };
    this.append(track);
    return track;
  }

  /**
   * Apply (SPEC §9): insert a Derived Track holding the modulated
   * `recording` directly below the source Track, auto-named from
   * `derivation`, and make it the Selected Track. The source is not changed.
   * If the source was deleted meanwhile, the Derived Track goes at the bottom.
   */
  addDerivedTrack(sourceId: TrackId, recording: Recording, derivation: Derivation): Track {
    const track: Track = {
      id: this.nextId++,
      name: derivedTrackName(derivation.originalName, derivation.params),
      recording,
      derivation,
    };
    const source = this.list.findIndex((t) => t.id === sourceId);
    this.insert(track, source < 0 ? this.list.length : source + 1);
    return track;
  }

  /**
   * Load a saved Stack (SPEC §11): every Track is removed, then `tracks` are
   * added top to bottom with new ids, and the Track at `selectedIndex` (or
   * none) becomes the Selected Track. Recording and Derivation objects are
   * kept as given, so Derived Tracks stay linked to their originals. A blank
   * name falls back to "Track N". Throws while a Track is recording.
   */
  restore(tracks: ReadonlyArray<Omit<Track, 'id' | 'recording'> & { readonly recording: Recording }>, selectedIndex: number | null): void {
    if (this.recordingId !== null) throw new Error('Cannot load a Stack while a Track is recording');
    this.setSelected(null);
    for (const { id } of this.list) {
      this.list = this.list.filter((t) => t.id !== id);
      this.emit({ type: 'track-removed', trackId: id });
    }
    for (const saved of tracks) {
      const trimmed = saved.name.trim();
      const track: Track = {
        id: this.nextId++,
        name: trimmed === '' ? defaultTrackName(this.list.map((t) => t.name)) : trimmed,
        recording: saved.recording,
        ...(saved.derivation && { derivation: saved.derivation }),
      };
      this.list = [...this.list, track];
      this.emit({ type: 'track-added', track, index: this.list.length - 1 });
    }
    this.setSelected(selectedIndex === null ? null : this.list[selectedIndex]?.id ?? null);
  }

  /**
   * Record again into an existing Track (SPEC §2): its Recording is cleared
   * while recording, and it becomes the Selected Track. Ask the user before
   * calling this on a Track that holds a Recording.
   */
  startReRecording(id: TrackId): Track {
    if (this.recordingId !== null) throw new Error('A Track is already recording');
    const existing = this.find(id);
    if (!existing) throw new Error(`No Track with id ${id}`);
    this.replacedRecording = { recording: existing.recording };
    const track = existing.recording === null ? existing : this.replace(id, { recording: null });
    this.setSelected(id);
    this.setRecording(id);
    return track;
  }

  /**
   * Store the finished Recording on the recording Track (replacing any old
   * one) and end recording. A re-recorded Derived Track becomes an ordinary
   * Track: its new Recording is not derived from anything.
   */
  finishRecording(recording: Recording): Track {
    const id = this.recordingId;
    if (id === null) throw new Error('No Track is recording');
    this.replacedRecording = null;
    const track = this.replace(id, { recording }, 'derivation');
    this.setRecording(null);
    return track;
  }

  /**
   * Recording could not start or failed. A new Track is dropped; a
   * re-recorded Track gets its old Recording back. No-op if none is recording.
   */
  abandonRecording(): void {
    const id = this.recordingId;
    if (id === null) return;
    const replaced = this.replacedRecording;
    this.replacedRecording = null;
    if (replaced) {
      if (replaced.recording !== null) this.replace(id, { recording: replaced.recording });
      this.setRecording(null);
      return;
    }
    if (this.selectedId === id) this.setSelected(null);
    this.setRecording(null);
    this.list = this.list.filter((t) => t.id !== id);
    this.emit({ type: 'track-removed', trackId: id });
  }

  /**
   * Rename a Track to the trimmed `name`. A blank name is rejected (the old
   * name stays). Returns whether the name was applied.
   */
  rename(id: TrackId, name: string): boolean {
    const trimmed = name.trim();
    const track = this.find(id);
    if (trimmed === '' || !track) return false;
    if (track.name !== trimmed) this.replace(id, { name: trimmed });
    return true;
  }

  /**
   * Delete a Track (any Track, not only the Selected Track). Deleting the
   * Selected Track clears the selection. The Track being recorded cannot be
   * deleted. Returns whether a Track was deleted.
   */
  remove(id: TrackId): boolean {
    if (id === this.recordingId || !this.find(id)) return false;
    if (this.selectedId === id) this.setSelected(null);
    this.list = this.list.filter((t) => t.id !== id);
    this.emit({ type: 'track-removed', trackId: id });
    return true;
  }

  /**
   * Move a Track so it ends up at `index` (0 = top), clamped to the Stack.
   * Returns whether the order changed.
   */
  move(id: TrackId, index: number): boolean {
    const from = this.list.findIndex((t) => t.id === id);
    if (from < 0) return false;
    const to = Math.min(Math.max(0, Math.trunc(index)), this.list.length - 1);
    if (to === from) return false;
    const rest = this.list.filter((t) => t.id !== id);
    this.list = [...rest.slice(0, to), this.list[from], ...rest.slice(to)];
    this.emit({ type: 'track-moved', trackId: id, index: to });
    return true;
  }

  private append(track: Track): void {
    this.insert(track, this.list.length);
  }

  private insert(track: Track, index: number): void {
    this.list = [...this.list.slice(0, index), track, ...this.list.slice(index)];
    this.emit({ type: 'track-added', track, index });
    this.setSelected(track.id);
  }

  private setSelected(id: TrackId | null): void {
    if (this.selectedId === id) return;
    this.selectedId = id;
    this.emit({ type: 'selected-track-changed', selectedId: id });
  }

  private setRecording(id: TrackId | null): void {
    if (this.recordingId === id) return;
    this.recordingId = id;
    this.emit({ type: 'recording-changed', recordingId: id });
  }

  private find(id: TrackId | null): Track | null {
    return id === null ? null : this.list.find((t) => t.id === id) ?? null;
  }

  /** Replace a Track by a copy with `change` merged in and the optional `drop` field removed. */
  private replace(id: TrackId, change: Partial<Omit<Track, 'id'>>, drop?: 'derivation'): Track {
    const index = this.list.findIndex((t) => t.id === id);
    if (index < 0) throw new Error(`No Track with id ${id}`);
    const track: { -readonly [K in keyof Track]: Track[K] } = { ...this.list[index], ...change };
    if (drop) delete track[drop];
    this.list = this.list.map((t, i) => (i === index ? track : t));
    this.emit({ type: 'track-changed', track });
    return track;
  }

  private emit(event: StackEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }
}

/**
 * Default name for a new Track: "Track N", where N is the smallest positive
 * number not already used by a Track named exactly "Track <number>".
 */
export function defaultTrackName(existingNames: Iterable<string>): string {
  const used = new Set<number>();
  for (const name of existingNames) {
    const match = /^Track ([1-9]\d*)$/.exec(name);
    if (match) used.add(Number(match[1]));
  }
  let n = 1;
  while (used.has(n)) n++;
  return `Track ${n}`;
}
