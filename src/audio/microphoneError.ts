const STILL_WORKS = 'Everything else, including importing audio files, still works.';

/**
 * The capture AudioWorklet failed to load. The browser reports this as an
 * AbortError, which would otherwise read as a busy microphone. Usual cause:
 * a page cached from before a new version was published asks for a capture
 * file that no longer exists.
 */
export class WorkletLoadError extends Error {
  override name = 'WorkletLoadError';
  constructor(cause: unknown) {
    super('The recording code failed to load', { cause });
  }
}

/**
 * A plain message for a failure to open the microphone (SPEC §2), or null
 * if `err` is not a microphone error. Error names are those getUserMedia
 * rejects with; `openMicrophone` raises NotSupportedError when the page has
 * no microphone API at all (an insecure http page).
 */
export function microphoneErrorMessage(err: unknown): string | null {
  const name = (err as { name?: unknown } | null)?.name;
  if (!(err instanceof Error || err instanceof DOMException) || typeof name !== 'string') return null;
  switch (name) {
    case 'WorkletLoadError':
      return 'Recording could not start because part of this page failed to load, probably because the page is '
        + `out of date. Reload it with Ctrl+Shift+R (Cmd+Shift+R on a Mac), then press Record again. ${STILL_WORKS}`;
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone access was blocked. To allow it, click the microphone or lock icon in the browser\'s '
        + 'address bar, set Microphone to Allow, then press Record again. If the browser does not ask, check '
        + `that your system privacy settings let this browser use the microphone. ${STILL_WORKS}`;
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No microphone was found. Plug in or switch on a microphone (or check it is enabled in your '
        + `system sound settings), then press Record again. ${STILL_WORKS}`;
    case 'NotReadableError':
    case 'AbortError':
      return 'The microphone could not be opened. Another program may be using it: close that program (for '
        + 'example a video call). Or your system privacy settings may block this browser from the microphone: '
        + `on Windows, check Settings > Privacy & security > Microphone. Then press Record again. ${STILL_WORKS}`;
    case 'NotSupportedError':
      return 'This browser does not allow microphone access on this page. Open the tool from its https:// '
        + `address in Chrome or Edge. ${STILL_WORKS}`;
    default:
      return null;
  }
}
