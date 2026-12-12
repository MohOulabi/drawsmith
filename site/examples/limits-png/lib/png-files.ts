import { join } from 'node:path';
import {
  DEFAULT_MAX_PIXELS,
  MAX_SIDE,
  renderDiagramPng,
} from '@drawsmith/export/node';

// The largest scale up to the one asked for at which a picture of this
// size stays within both limits.
// [!mark fits:10]
export function scaleThatFits(
  width: number,
  height: number,
  wanted: number,
  maxPixels: number = DEFAULT_MAX_PIXELS
): number {
  const bySide = MAX_SIDE / Math.max(width, height);
  const byPixels = Math.sqrt(maxPixels / (width * height));
  return Math.min(wanted, Math.floor(Math.min(bySide, byPixels) * 100) / 100);
}

// A PNG at the scale asked for, or at the largest that fits.
// [!mark fit-png:10]
export async function pngThatFits(
  source: string,
  wanted: number,
  maxPixels: number = DEFAULT_MAX_PIXELS
) {
  // [!note At scale 1 the picture is the diagram's own size, which gives the sum its numbers.]
  const first = await renderDiagramPng(source, { scale: 1, maxPixels });
  if (first.status !== 'ok') return first;
  const scale = scaleThatFits(first.width, first.height, wanted, maxPixels);
  return renderDiagramPng(source, { scale, maxPixels });
}

// Text in a font of your own, or in a script the bundled fonts lack, from
// a file that holds every letter the diagram uses.
// [!mark own-font:8]
export function pngInYourFont(source: string) {
  return renderDiagramPng(source, {
    scale: 2,
    fallbackFonts: [
      // [!note TrueType, OpenType or WOFF. A WOFF2 file is left out with font-unreadable.]
      join(process.cwd(), 'fonts/NotoSansJP-Regular.ttf'),
    ],
  });
}

// Every font installed on this machine may be used as well.
// [!mark system:3]
export function pngWithInstalledFonts(source: string) {
  // [!note The picture can then change from one machine to the next, and glyph-missing is not given.]
  return renderDiagramPng(source, { scale: 2, systemFonts: true });
}
