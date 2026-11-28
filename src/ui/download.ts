/**
 * A file name for a download, e.g. "Track 1.wav": the name with characters
 * that file systems reject replaced by "_", or `fallback` if it is blank.
 */
export function downloadFileName(name: string, extension: string, fallback = 'Track'): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return `${safe || fallback}.${extension}`;
}

/** Hand a Blob to the browser as a download named `fileName`. */
export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoke after the click has been handled, or some browsers cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
