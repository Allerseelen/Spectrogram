import { describe, expect, it } from 'vitest';
import { deleteTrackPrompt, stackSizeWarning } from './trackManagement';

describe('deleteTrackPrompt', () => {
  it('asks to confirm deleting the named Track (SPEC §1)', () => {
    expect(deleteTrackPrompt({ name: 'vowel /a/' })).toBe(
      'Are you sure you want to delete the Track "vowel /a/"?',
    );
  });
});

describe('stackSizeWarning', () => {
  it('stays quiet up to 8 Tracks', () => {
    expect(stackSizeWarning(0)).toBeNull();
    expect(stackSizeWarning(8)).toBeNull();
  });

  it('warns about projector legibility above 8 Tracks, with no hard limit', () => {
    expect(stackSizeWarning(9)).toMatch(/may not be legible on a projector/);
    expect(stackSizeWarning(40)).toMatch(/may not be legible on a projector/);
  });
});
