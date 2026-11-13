// The @font-face rules a drawing page needs to draw labels as the tables
// measured them: each default face's Fustat file, and its Inter Arabic file
// for the code points that face's second table measures.
import { resolve } from 'node:path';
import {
  DEFAULT_FACE_FILES,
  FALLBACK_FAMILY,
  FAMILY,
  FONTS_DIR,
  fallbackCodePoints,
  rangesOf,
} from '../../text/lib/fonts.ts';

/** The rules, with each TrueType file's URL from `url` (given its path). */
export function fontFaceRules(url: (path: string) => string): string {
  const hex = (n: number) => n.toString(16).toUpperCase();
  return DEFAULT_FACE_FILES.map(f => {
    const range = rangesOf(fallbackCodePoints(f))
      .map(([a, b]) => `U+${hex(a)}-${hex(b)}`)
      .join(',');
    return (
      `@font-face{font-family:'${FAMILY}';font-weight:${f.weight};` +
      `src:url('${url(resolve(FONTS_DIR, f.file))}') format('truetype')}\n` +
      `@font-face{font-family:'${FALLBACK_FAMILY}';font-weight:${f.weight};` +
      `unicode-range:${range};` +
      `src:url('${url(resolve(FONTS_DIR, f.fallback))}') format('truetype')}`
    );
  }).join('\n');
}
