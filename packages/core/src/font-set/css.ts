// The `@font-face` rules a page needs to draw a font set's families in the
// faces they were measured in.

import type { FontSet } from './set';

/** Options for `fontFaceCss`. */
export interface FontFaceCssOptions {
  /** `font-display`. Absent: `block`. Labels are measured in these faces,
   *  so text drawn first in a fallback font would be the wrong width and
   *  then jump when the face arrives; `block` keeps it invisible for the
   *  short time a face takes to load and draws it once, in the face it was
   *  measured in. `swap` shows text at once at the cost of that jump. */
  display?: 'block' | 'swap' | 'fallback' | 'optional' | 'auto';
}

const FORMATS: [RegExp, string][] = [
  [/\.woff2(?:[?#]|$)/i, 'woff2'],
  [/\.woff(?:[?#]|$)/i, 'woff'],
  [/\.ttf(?:[?#]|$)/i, 'truetype'],
  [/\.otf(?:[?#]|$)/i, 'opentype'],
];

function cssString(text: string): string {
  return `"${text.replace(/[\\"]/g, m => `\\${m}`).replace(/[\n\r]/g, '')}"`;
}

/**
 * The `@font-face` rules for every face of the set with URLs, as CSS text
 * for the host to place in its page. Each file gets its table's
 * `unicode-range`, so the page draws a file for exactly the characters
 * measured from it. A face split over several files lists them last first:
 * where ranges overlap, CSS tries the rule defined last first, which is the
 * table the measurer reads first.
 */
export function fontFaceCss(
  set: FontSet,
  options: FontFaceCssOptions = {}
): string {
  const display = options.display ?? 'block';
  const rules: string[] = [];
  for (const family of set.families)
    for (const face of family.faces) {
      const urls = face.urls ?? [];
      for (let i = urls.length - 1; i >= 0; i--) {
        const url = urls[i] as string;
        const format = FORMATS.find(([re]) => re.test(url))?.[1];
        const range = face.unicodeRange?.[i];
        rules.push(
          '@font-face {\n' +
            `  font-family: ${cssString(family.name)};\n` +
            `  src: url(${cssString(url)})${format ? ` format("${format}")` : ''};\n` +
            `  font-weight: ${face.weight};\n` +
            `  font-style: ${face.italic ? 'italic' : 'normal'};\n` +
            `  font-display: ${display};\n` +
            (range ? `  unicode-range: ${range};\n` : '') +
            '}\n'
        );
      }
    }
  return rules.join('');
}
