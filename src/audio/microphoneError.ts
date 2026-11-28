const STILL_WORKS = 'Everything else, including importing audio files, still works.';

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
      return 'The microphone could not be opened, probably because another program is using it. Close that '
        + `program (for example a video call), then press Record again. ${STILL_WORKS}`;
    case 'NotSupportedError':
      return 'This browser does not allow microphone access on this page. Open the tool from its https:// '
        + `address in Chrome or Edge. ${STILL_WORKS}`;
    default:
      return null;
  }
}
