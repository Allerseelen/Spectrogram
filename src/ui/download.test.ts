import { describe, expect, it } from 'vitest';
import { downloadFileName } from './download';

describe('downloadFileName', () => {
  it('names the file after the Track', () => {
    expect(downloadFileName('Track 1', 'wav')).toBe('Track 1.wav');
  });

  it('replaces characters that file systems reject', () => {
    expect(downloadFileName('a/b\\c:d*e?f"g<h>i|j', 'wav')).toBe('a_b_c_d_e_f_g_h_i_j.wav');
  });

  it('falls back to a default name when nothing usable is left', () => {
    expect(downloadFileName('  ', 'png', 'Stack')).toBe('Stack.png');
  });
});
