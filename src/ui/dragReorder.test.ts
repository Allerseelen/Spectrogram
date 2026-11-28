import { describe, expect, it } from 'vitest';
import { dropIndex } from './dragReorder';

// Four Tracks, 100 px tall with 10 px gaps; midpoints at 50, 160, 270, 380.
const tracks = [0, 110, 220, 330].map((top) => ({ top, height: 100 }));

describe('dropIndex', () => {
  it('moves a Track down past every Track whose middle the pointer has crossed', () => {
    expect(dropIndex(250, tracks, 0)).toBe(1);
    expect(dropIndex(400, tracks, 0)).toBe(3);
  });

  it('moves a Track up', () => {
    expect(dropIndex(40, tracks, 3)).toBe(0);
    expect(dropIndex(200, tracks, 3)).toBe(2);
  });

  it('keeps the Track in place while the pointer stays near it', () => {
    expect(dropIndex(130, tracks, 1)).toBe(1);
    expect(dropIndex(250, tracks, 1)).toBe(1);
  });

  it('clamps above the top and below the bottom of the Stack', () => {
    expect(dropIndex(-500, tracks, 2)).toBe(0);
    expect(dropIndex(5000, tracks, 0)).toBe(3);
  });
});
