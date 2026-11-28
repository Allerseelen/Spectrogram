/** A Track's vertical extent on screen (e.g. from getBoundingClientRect). */
export interface VerticalSpan {
  readonly top: number;
  readonly height: number;
}

/**
 * Where a dragged Track lands (0 = top) when released at `pointerY`: just
 * below every other Track whose middle is above the pointer. `tracks` lists
 * every Track top to bottom, the dragged one (at `fromIndex`) included.
 */
export function dropIndex(pointerY: number, tracks: readonly VerticalSpan[], fromIndex: number): number {
  let index = 0;
  for (const [i, t] of tracks.entries()) {
    if (i !== fromIndex && t.top + t.height / 2 < pointerY) index++;
  }
  return index;
}
