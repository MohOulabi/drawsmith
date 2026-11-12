// A pixel comparison that tells real differences from anti-aliasing. A
// pixel differs when some channel is more than `TOLERANCE` apart. It is
// counted as an edge, not a difference, when each image's colour there
// lies within the range of colours the other image has within one pixel
// of it: an edge drawn a fraction of a pixel to one side, or with a
// little more or less coverage, mixes the same neighbouring colours.
import type { Image } from './png.ts';

/** Largest channel difference, out of 255, that counts as the same. */
export const TOLERANCE = 24;

export interface Difference {
  /** Pixels compared: the area both images cover. */
  pixels: number;
  /** Pixels that differ beyond anti-aliasing. */
  differ: number;
  /** Pixels that differ only as a shifted edge does. */
  edges: number;
  /** The first image faded, with differences in red and edges in amber. */
  picture: Image;
}

function close(a: Uint8Array, i: number, b: Uint8Array, j: number): boolean {
  return (
    Math.abs((a[i] as number) - (b[j] as number)) <= TOLERANCE &&
    Math.abs((a[i + 1] as number) - (b[j + 1] as number)) <= TOLERANCE &&
    Math.abs((a[i + 2] as number) - (b[j + 2] as number)) <= TOLERANCE &&
    Math.abs((a[i + 3] as number) - (b[j + 3] as number)) <= TOLERANCE
  );
}

/** Whether the colour of `other` at (x, y) lies, channel by channel and
 *  within the tolerance, between the least and most of `img` within one
 *  pixel of (x, y). */
function nearby(
  img: Image,
  other: Image,
  x: number,
  y: number,
  ow: number
): boolean {
  const j = (y * ow + x) * 4;
  for (let c = 0; c < 4; c++) {
    let lo = 255;
    let hi = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= img.width || ny >= img.height) continue;
        const v = img.data[(ny * img.width + nx) * 4 + c] as number;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    const v = other.data[j + c] as number;
    if (v < lo - TOLERANCE || v > hi + TOLERANCE) return false;
  }
  return true;
}

/** Compares `a` and `b` over the area both cover. */
export function compareImages(a: Image, b: Image): Difference {
  const w = Math.min(a.width, b.width);
  const h = Math.min(a.height, b.height);
  const out = new Uint8Array(w * h * 4);
  let differ = 0;
  let edges = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * a.width + x) * 4;
      const j = (y * b.width + x) * 4;
      const o = (y * w + x) * 4;
      const grey =
        ((a.data[i] as number) +
          (a.data[i + 1] as number) +
          (a.data[i + 2] as number)) /
        3;
      out[o] = out[o + 1] = out[o + 2] = 160 + grey / 4;
      out[o + 3] = 255;
      if (close(a.data, i, b.data, j)) continue;
      if (nearby(a, b, x, y, b.width) && nearby(b, a, x, y, a.width)) {
        edges++;
        out.set([245, 166, 35], o);
      } else {
        differ++;
        out.set([220, 20, 60], o);
      }
    }
  return {
    pixels: w * h,
    differ,
    edges,
    picture: { width: w, height: h, data: out },
  };
}
