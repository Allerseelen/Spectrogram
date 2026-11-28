/** What the delete prompt needs to know about a Track. */
export interface DeletedTrackInfo {
  readonly name: string;
  /** How many Derived Tracks refer to its Recording (see `derivedTrackCount`). */
  readonly derivedCount?: number;
}

/**
 * The confirmation shown before deleting a Track (SPEC §1), with a sentence
 * about its Derived Tracks when it has any.
 */
export function deleteTrackPrompt(track: DeletedTrackInfo): string {
  const parts = [`Are you sure you want to delete the Track "${track.name}"?`];
  const n = track.derivedCount ?? 0;
  if (n > 0) parts.push(`Its ${n} Derived ${n === 1 ? 'Track' : 'Tracks'} will be kept.`);
  return parts.join(' ');
}

/** Above this many Tracks the Stack gets hard to read on a projector (SPEC §1). */
export const LEGIBLE_TRACK_COUNT = 8;

/** A non-blocking warning for a tall Stack, or null. There is no hard limit. */
export function stackSizeWarning(trackCount: number): string | null {
  if (trackCount <= LEGIBLE_TRACK_COUNT) return null;
  return `The Stack has ${trackCount} Tracks and may not be legible on a projector.`;
}
