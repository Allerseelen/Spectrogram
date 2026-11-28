import type { Stack, TrackId } from '../stack/stack';
import { dropIndex } from './dragReorder';

/**
 * Reordering Tracks (SPEC §1): drag a Track's grip to a new position, or
 * focus the grip and press Arrow Up / Arrow Down. While dragging, a line
 * marks where the Track will land. The Stack does the move; the Stack view
 * moves the element when it hears `track-moved`.
 */
export class TrackReorder {
  private drag: { id: TrackId; from: number; to: number; pointerId: number } | null = null;

  /** `trackElements` lists the Track elements top to bottom, in Stack order. */
  constructor(
    private readonly stack: Stack,
    private readonly trackElements: () => HTMLElement[],
  ) {}

  /** A grip button for one Track; put it in the Track's title bar. */
  createGrip(id: TrackId): HTMLButtonElement {
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'track-grip';
    grip.textContent = '⠿';
    grip.title = 'Drag to move this Track (or press Arrow Up / Arrow Down)';
    grip.setAttribute('aria-label', 'Move Track');
    grip.addEventListener('pointerdown', (e) => this.onPointerDown(e, id, grip));
    grip.addEventListener('pointermove', (e) => this.onPointerMove(e));
    grip.addEventListener('pointerup', (e) => this.onPointerUp(e));
    grip.addEventListener('pointercancel', () => this.endDrag());
    grip.addEventListener('lostpointercapture', () => this.endDrag());
    grip.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (step === 0) return;
      e.preventDefault();
      const from = this.indexOf(id);
      if (from >= 0 && this.stack.move(id, from + step)) grip.focus(); // moving the element can drop focus
    });
    return grip;
  }

  private indexOf(id: TrackId): number {
    return this.stack.tracks.findIndex((t) => t.id === id);
  }

  private onPointerDown(e: PointerEvent, id: TrackId, grip: HTMLElement): void {
    if (e.button !== 0) return;
    const from = this.indexOf(id);
    if (from < 0) return;
    e.preventDefault(); // no text selection while dragging
    grip.setPointerCapture(e.pointerId);
    this.drag = { id, from, to: from, pointerId: e.pointerId };
    this.trackElements()[from]?.classList.add('dragging');
  }

  private onPointerMove(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const elements = this.trackElements();
    drag.to = dropIndex(e.clientY, elements.map((el) => el.getBoundingClientRect()), drag.from);
    this.showDropMarker(elements, drag.from, drag.to);
  }

  private onPointerUp(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    this.endDrag();
    this.stack.move(drag.id, drag.to);
  }

  private endDrag(): void {
    if (!this.drag) return;
    this.drag = null;
    for (const el of this.trackElements()) el.classList.remove('dragging', 'drop-before', 'drop-after');
  }

  /** Mark the gap the dragged Track would land in (nothing when it stays put). */
  private showDropMarker(elements: HTMLElement[], from: number, to: number): void {
    for (const [i, el] of elements.entries()) {
      el.classList.toggle('drop-before', to < from && i === to);
      el.classList.toggle('drop-after', to > from && i === to);
    }
  }
}
