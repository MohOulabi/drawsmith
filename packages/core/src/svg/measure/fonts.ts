import { FONT_KEYS } from '../../model/constants';
import type { FontKey, FontName } from '../../model/types';
import type { TextMeasurer, TextStyle } from '../../text/types';
import type { Theme } from '../../theme/theme';

/**
 * Which face measures text in each font a document names. Text is measured
 * in the face it is drawn in, or the drawing says it was not:
 *
 * - `sans`, or no font: the measurer's default face, which is the face
 *   the theme's `sans` stack draws.
 * - `serif`, `mono` and `rounded`: the face of the first family the
 *   theme's stack for the key names, when the measurer has one. With none,
 *   the text is measured and drawn in the default font.
 * - A host family, or a family list: the face of its first family, when
 *   the measurer has one, and the list is drawn as written. With none, the
 *   text is measured with the default face and drawn with the family first
 *   and the default font after it.
 *
 * A measurer that cannot say which families it has (no `hasFamily`) is
 * given each font as the document names it, as before.
 */

/** The font text is set in where the document names none: the theme's
 *  `font`, else `sans`. Measuring asks it, and drawing draws what
 *  measuring chose, so the two cannot disagree. */
export function defaultFont(theme: Theme): FontKey {
  return theme.font ?? 'sans';
}

/** Whether a font name is one of the theme's keys. */
export function isFontKey(name: string): name is FontKey {
  return (FONT_KEYS as readonly string[]).includes(name);
}

/** The first family of a CSS family list, without its quotes:
 *  `"IBM Plex Sans", sans-serif` gives `IBM Plex Sans`. */
export function firstFamily(list: string): string {
  const s = list.trim();
  const q = s[0];
  if (q === '"' || q === "'") {
    const end = s.indexOf(q, 1);
    return (end < 0 ? s.slice(1) : s.slice(1, end)).trim();
  }
  const comma = s.indexOf(',');
  return (comma < 0 ? s : s.slice(0, comma)).trim().replace(/\s+/g, ' ');
}

/** A family name as one quoted CSS string. A name that holds both kinds
 *  of quote loses its double quotes. */
export function quotedFamily(name: string): string {
  return name.includes("'") ? `"${name.replace(/"/g, '')}"` : `'${name}'`;
}

/** What a measurer that understands font names gives: each style's
 *  `family` is a font name from a document. */
export interface FontMeasurer extends TextMeasurer {
  /** Whether text in a font name is measured in the face it is drawn
   *  in. */
  hasFamily(name: string): boolean;
}

/**
 * A measurer that takes the font names of a document as families: each is
 * turned into the family whose face measures it, by the rules above,
 * before `measurer` sees it.
 */
export function fontMeasurer(
  measurer: TextMeasurer,
  theme: Theme
): FontMeasurer {
  const has = measurer.hasFamily?.bind(measurer);
  const resolved = new Map<string, string | undefined>();
  function familyOf(name: string | undefined): string | undefined {
    if (name === undefined || !has) return name;
    if (resolved.has(name)) return resolved.get(name);
    let family: string | undefined;
    if (name !== 'sans') {
      const first = firstFamily(isFontKey(name) ? theme.fonts[name] : name);
      if (first !== '' && has(first)) family = first;
    }
    resolved.set(name, family);
    return family;
  }
  function styleOf(style: TextStyle): TextStyle {
    if (style.family === undefined || !has) return style;
    const family = familyOf(style.family);
    if (family === style.family) return style;
    const { family: _given, ...rest } = style;
    return family === undefined ? rest : { ...rest, family };
  }
  return {
    id: measurer.id,
    deterministic: measurer.deterministic,
    measure: (text, style) => measurer.measure(text, styleOf(style)),
    metrics: style => measurer.metrics(styleOf(style)),
    ...(measurer.covers && {
      covers: (text: string, style: TextStyle) =>
        measurer.covers?.(text, styleOf(style)) ?? true,
    }),
    ...(measurer.missingFace && {
      missingFace: (style: TextStyle) => measurer.missingFace?.(styleOf(style)),
    }),
    hasFamily: (name: FontName) =>
      !has || name === 'sans' || familyOf(name) !== undefined,
  };
}
