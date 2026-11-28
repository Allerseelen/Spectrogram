/**
 * Nothing is saved automatically (SPEC §8): while the Stack holds any
 * Tracks, ask the browser to warn before the page closes or reloads.
 * `page` is `window`; `trackCount` is read at close time.
 */
export function warnBeforeClose(page: EventTarget, trackCount: () => number): void {
  page.addEventListener('beforeunload', (event) => {
    if (trackCount() === 0) return;
    event.preventDefault();
    // Older Chromium shows the prompt only when returnValue is set.
    (event as Event & { returnValue: unknown }).returnValue = true;
  });
}
