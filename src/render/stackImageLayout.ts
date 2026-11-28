export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface StackImageSpacing {
  /** Blank margin around the whole image. */
  readonly padding: number;
  /** Height of the band holding a Track name, above its Spectrogram. */
  readonly nameHeight: number;
  /** Space between one Track's Spectrogram and the next Track's name. */
  readonly gap: number;
}

export interface StackImageTrack {
  /** Top-left of the Track name band. */
  readonly nameX: number;
  readonly nameY: number;
  /** Top-left of the Track's Spectrogram image (axes included). */
  readonly imageX: number;
  readonly imageY: number;
}

export interface StackImageLayout {
  readonly width: number;
  readonly height: number;
  /** One entry per Track, top to bottom. */
  readonly tracks: readonly StackImageTrack[];
}

/**
 * Where each Track goes in an exported Stack PNG (SPEC §8): Tracks top to
 * bottom, each as its name above its Spectrogram image (already drawn with
 * its axes), in one image as wide as the widest Track. All in pixels.
 */
export function stackImageLayout(images: readonly Size[], spacing: StackImageSpacing): StackImageLayout {
  const { padding, nameHeight, gap } = spacing;
  let y = padding;
  const tracks = images.map((image, i) => {
    if (i > 0) y += gap;
    const track = { nameX: padding, nameY: y, imageX: padding, imageY: y + nameHeight };
    y += nameHeight + image.height;
    return track;
  });
  const widest = Math.max(0, ...images.map((image) => image.width));
  return { width: widest + 2 * padding, height: y + padding, tracks };
}
