import { describe, expect, it } from 'vitest';
import { WorkletLoadError, microphoneErrorMessage } from './microphoneError';

const domError = (name: string) => new DOMException('browser text', name);

describe('microphoneErrorMessage', () => {
  it('explains how to allow access when permission is denied', () => {
    const message = microphoneErrorMessage(domError('NotAllowedError'));
    expect(message).toMatch(/microphone access was blocked/i);
    expect(message).toMatch(/address bar/i);
    expect(message).toMatch(/allow/i);
  });

  it('says no microphone was found when no device exists', () => {
    expect(microphoneErrorMessage(domError('NotFoundError'))).toMatch(/no microphone was found/i);
    expect(microphoneErrorMessage(domError('OverconstrainedError'))).toMatch(/no microphone was found/i);
  });

  it('says the microphone is busy or blocked by the system when it cannot be opened', () => {
    const message = microphoneErrorMessage(domError('NotReadableError'));
    expect(message).toMatch(/another program/i);
    expect(message).toMatch(/privacy settings/i);
  });

  it('asks for a reload, not a closed program, when the capture code failed to load', () => {
    // e.g. a page cached from before a new version was published asks for a file that no longer exists.
    const message = microphoneErrorMessage(new WorkletLoadError(domError('AbortError')));
    expect(message).toMatch(/reload/i);
    expect(message).toContain('Ctrl+Shift+R');
    expect(message).not.toMatch(/another program/i);
    expect(message).toMatch(/import/i);
  });

  it('asks for a secure page when the browser offers no microphone API', () => {
    expect(microphoneErrorMessage(domError('NotSupportedError'))).toMatch(/https/i);
  });

  it('reminds the user that the rest of the app keeps working', () => {
    for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'NotSupportedError']) {
      expect(microphoneErrorMessage(domError(name))).toMatch(/import/i);
    }
  });

  it('returns null for errors that are not about the microphone', () => {
    expect(microphoneErrorMessage(new Error('worker crashed'))).toBeNull();
    expect(microphoneErrorMessage('oops')).toBeNull();
  });
});
