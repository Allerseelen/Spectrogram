import type { Recording } from '../audio/recorder';
import { encodeWav } from '../audio/wav';
import { stackImageLayout } from '../render/stackImageLayout';
import { download, downloadFileName } from './download';

/** A Track as the PNG export sees it: its name and its canvas (Spectrogram with axes, as drawn). */
export interface TrackImage {
  readonly name: string;
  readonly canvas: HTMLCanvasElement;
}

const NAME_FONT_PX = 18;

/** Export Track (SPEC §8): download the Track's Recording as "<name>.wav". */
export function exportTrackWav(name: string, recording: Recording): void {
  const blob = new Blob([encodeWav(recording)], { type: 'audio/wav' });
  download(blob, downloadFileName(name, 'wav'));
}

/**
 * Export Stack (SPEC §8): download one PNG of every Track top to bottom,
 * each as its name above its Spectrogram with axes, on a white background.
 * Drawn at the screen's pixel density, so it is as sharp as on screen.
 */
export async function exportStackPng(tracks: readonly TrackImage[], fileName = 'Stack'): Promise<void> {
  const scale = window.devicePixelRatio || 1;
  const layout = stackImageLayout(
    tracks.map(({ canvas }) => ({ width: canvas.width, height: canvas.height })),
    { padding: Math.round(16 * scale), nameHeight: Math.round(30 * scale), gap: Math.round(16 * scale) },
  );
  const out = document.createElement('canvas');
  out.width = layout.width;
  out.height = layout.height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.fillStyle = '#111111';
  ctx.font = `600 ${Math.round(NAME_FONT_PX * scale)}px system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  tracks.forEach(({ name, canvas }, i) => {
    const at = layout.tracks[i];
    ctx.fillText(name, at.nameX, at.nameY);
    if (canvas.width > 0 && canvas.height > 0) ctx.drawImage(canvas, at.imageX, at.imageY);
  });
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode the PNG');
  download(blob, downloadFileName(fileName, 'png', 'Stack'));
}
