import { describe, expect, it } from 'vitest';
import { resolveGesture } from './pointerGesture';

// A 10 s view drawn 500 px wide, starting 100 px from the canvas edge: 50 px per second.
const VIEW = { startS: 0, endS: 10 };
const PLOT = { x: 100, w: 500 };

describe('resolveGesture', () => {
  const DURATION = 4; // the Recording ends at x = 300

  it('treats a press and release in place as a click that moves the playhead', () => {
    expect(resolveGesture(150, 150, VIEW, PLOT, DURATION)).toEqual({ kind: 'seek', timeS: 1 });
  });

  it('tolerates a few pixels of jitter in a click', () => {
    expect(resolveGesture(150, 153, VIEW, PLOT, DURATION)).toEqual({ kind: 'seek', timeS: 1 });
  });

  it('turns a drag into a Region, whichever way it goes', () => {
    expect(resolveGesture(150, 200, VIEW, PLOT, DURATION)).toEqual({ kind: 'region', region: { startS: 1, endS: 2 } });
    expect(resolveGesture(200, 150, VIEW, PLOT, DURATION)).toEqual({ kind: 'region', region: { startS: 1, endS: 2 } });
  });

  it('ends a Region dragged past the Recording at the Recording end', () => {
    expect(resolveGesture(250, 450, VIEW, PLOT, DURATION)).toEqual({ kind: 'region', region: { startS: 3, endS: 4 } });
  });

  it('moves the playhead to the Recording end for a click or drag entirely after it', () => {
    expect(resolveGesture(400, 400, VIEW, PLOT, DURATION)).toEqual({ kind: 'seek', timeS: 4 });
    expect(resolveGesture(400, 500, VIEW, PLOT, DURATION)).toEqual({ kind: 'seek', timeS: 4 });
  });
});
