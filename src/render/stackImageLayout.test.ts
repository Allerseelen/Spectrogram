import { describe, expect, it } from 'vitest';
import { stackImageLayout } from './stackImageLayout';

const spacing = { padding: 10, nameHeight: 30, gap: 20 };

describe('stackImageLayout (Export Stack PNG)', () => {
  it('stacks Tracks top to bottom, each name above its Spectrogram with axes', () => {
    const layout = stackImageLayout([{ width: 800, height: 300 }, { width: 800, height: 300 }], spacing);
    expect(layout.tracks).toEqual([
      { nameX: 10, nameY: 10, imageX: 10, imageY: 40 },
      { nameX: 10, nameY: 360, imageX: 10, imageY: 390 },
    ]);
    expect(layout.width).toBe(820);
    expect(layout.height).toBe(700);
  });

  it('is as wide as the widest Track', () => {
    const layout = stackImageLayout([{ width: 600, height: 100 }, { width: 900, height: 100 }], spacing);
    expect(layout.width).toBe(920);
  });

  it('is just the padding for an empty Stack', () => {
    expect(stackImageLayout([], spacing)).toEqual({ width: 20, height: 20, tracks: [] });
  });
});
