/*
 * The fonts a PNG renderer is given, checked before it draws. resvg passes
 * over a file it cannot read, and draws a character no font has as an
 * empty box, both without a word, so each font is read here first: one
 * that cannot be is left out with a warning, and the text's characters
 * are looked up in the character maps of the rest. Pure: reading a path
 * is the entry's.
 */
import type { FontSet } from '@drawsmith/core/font-set';
import { parseXml, type XmlElement } from '../flatten/xml';
import { sfntOf } from '../fonts/files';
import { isWoff2 } from '../fonts/woff';
import { readFontFile, type Sfnt } from '../pdf/font/sfnt';

/** Something said about a PNG on its way out. */
export interface PngWarning {
  from: 'png';
  /** `font-unreadable`: a font given that could not be read, or that is
   *  not a TrueType, OpenType or WOFF font, left out of the drawing.
   *  `glyph-missing`: a character no font given has, or only a file of
   *  a font set's face the renderer does not draw from, drawn as an empty
   *  box. Stable across versions. */
  code: 'font-unreadable' | 'glyph-missing';
  /** Always `warning`: text is drawn in another font, or as empty
   *  boxes. */
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
}

/** A font a host gave, with what a warning calls it: its path, or where
 *  its bytes were given. */
export interface NamedFont {
  font: string | Uint8Array;
  name: string;
  /** For a file of a font set's face given as several files, the face, as
   *  a warning names it (`Brand 400 italic`). */
  face?: string;
}

/** A font given and read: its faces, by what `readGivenFont` found. */
export interface ReadFont {
  given: NamedFont;
  faces: readonly Sfnt[];
}

/** The fonts given besides the bundled ones, each named: `fallbackFonts`
 *  (as `list`, which the wasm entry calls `fonts`), then the font set's
 *  files. */
export function namedFonts(
  list: readonly (string | Uint8Array)[],
  listName: string,
  set: FontSet | undefined
): NamedFont[] {
  const out: NamedFont[] = list.map((font, i) => ({
    font,
    name: typeof font === 'string' ? font : `${listName}[${i}]`,
  }));
  for (const family of set?.families ?? [])
    for (const face of family.faces) {
      const files = face.files ?? [];
      const label = `${family.name} ${face.weight}${face.italic ? ' italic' : ''}`;
      for (const [i, font] of files.entries())
        out.push({
          font,
          name:
            typeof font === 'string'
              ? font
              : files.length > 1
                ? `file ${i + 1} of the font set's ${label}`
                : `a file of the font set's ${family.name}`,
          ...(files.length > 1 ? { face: label } : {}),
        });
    }
  return out;
}

/** The warning for a font left out. */
export function unreadable(name: string, why: string): PngWarning {
  return {
    from: 'png',
    code: 'font-unreadable',
    severity: 'warning',
    message: `The font ${name} ${why}, so it was left out and its text is drawn in the next font that has it.`,
  };
}

/**
 * The bytes of a font a host gave, as a plain sfnt with its faces, or a
 * warning saying why it cannot be drawn with. Throws, as before, for the
 * bytes of a WOFF2 file given as bytes.
 */
export function readGivenFont(
  bytes: Uint8Array,
  given: NamedFont,
  inflate: (data: Uint8Array) => Uint8Array
): { sfnt: Uint8Array; faces: Sfnt[] } | PngWarning {
  if (isWoff2(bytes)) {
    if (typeof given.font !== 'string')
      return { sfnt: sfntOf(bytes, inflate, 'renderPng'), faces: [] };
    return unreadable(
      given.name,
      'is a WOFF2 file, which cannot be drawn into a PNG (give its TrueType, OpenType or WOFF file)'
    );
  }
  try {
    const sfnt = sfntOf(bytes, inflate, 'renderPng');
    return { sfnt, faces: readFontFile(sfnt) };
  } catch {
    return unreadable(given.name, 'is not a TrueType, OpenType or WOFF font');
  }
}

/** Characters that draw nothing of their own: white space, controls,
 *  the marks that steer bidi, and those that join the character before
 *  them (marks, joiners and variation selectors), as the PDF writer
 *  skips them. */
const DRAWS_NOTHING = /[\s\p{Cc}؜‎‏‪-‮⁦-⁩]|\p{M}|‌|‍|[︀-️]|[\u{e0100}-\u{e01ef}]/u;

function textOf(el: XmlElement, out: Set<string>): void {
  for (const c of el.children)
    if (c.kind === 'text') for (const ch of c.text) out.add(ch);
    else if (c.kind === 'element') textOf(c, out);
}

function walk(el: XmlElement, out: Set<string>): void {
  for (const c of el.children)
    if (c.kind !== 'element' || c.name === 'title' || c.name === 'desc')
      continue;
    else if (c.name === 'text') textOf(c, out);
    else walk(c, out);
}

/** Characters as a warning lists them: the first twelve, each with its
 *  code point. */
function listed(chars: readonly string[]): string {
  return (
    chars
      .slice(0, 12)
      .map(
        c =>
          `${c} (U+${(c.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')})`
      )
      .join(', ') + (chars.length > 12 ? ', ...' : '')
  );
}

const hasChar = (faces: readonly Sfnt[], ch: string): boolean =>
  faces.some(f => f.glyphOf(ch.codePointAt(0) as number) !== 0);

/**
 * The `glyph-missing` warnings for the characters of a flat SVG's text
 * the renderer has no glyph for, from `base` (the fonts it always has)
 * and the fonts given. A font set's face given as several files (one per
 * script) is drawn from its first file that could be read only, since the
 * renderer takes one file per face: a character only its other files
 * have is named in a warning of its own, saying which file is drawn.
 * Every other character no font has is named in one warning, which says
 * to give a font for it in `where`.
 */
export function missingGlyphs(
  svg: string,
  base: readonly Sfnt[],
  given: readonly ReadFont[],
  where: string
): PngWarning[] {
  const chars = new Set<string>();
  for (const node of parseXml(svg))
    if (node.kind === 'element') walk(node, chars);
  const drawn = [...base];
  const split = new Map<string, { used: string; aside: Sfnt[] }>();
  for (const { given: g, faces } of given) {
    const face = g.face === undefined ? undefined : split.get(g.face);
    if (face) face.aside.push(...faces);
    else {
      drawn.push(...faces);
      if (g.face !== undefined) split.set(g.face, { used: g.name, aside: [] });
    }
  }
  const missing = [...chars].filter(
    ch => !DRAWS_NOTHING.test(ch) && !hasChar(drawn, ch)
  );
  const out: PngWarning[] = [];
  const left = new Set(missing);
  for (const [label, { used, aside }] of split) {
    const only = missing.filter(ch => hasChar(aside, ch));
    if (only.length === 0) continue;
    for (const ch of only) left.delete(ch);
    const one = only.length === 1;
    out.push({
      from: 'png',
      code: 'glyph-missing',
      severity: 'warning',
      message: `The font set's ${label} is given as several files, and a PNG is drawn from one file per face: ${used}, which lacks ${one ? 'the character' : `${only.length} characters the other files have:`} ${listed(only)}; ${one ? 'it is' : 'they are'} drawn as an empty box. Give the face as one file that holds every script it is used for.`,
    });
  }
  const rest = [...left];
  if (rest.length > 0) {
    const one = rest.length === 1;
    out.push({
      from: 'png',
      code: 'glyph-missing',
      severity: 'warning',
      message: `No font given has ${one ? 'the character' : `${rest.length} characters:`} ${listed(rest)}; ${one ? 'it is' : 'they are'} drawn as an empty box. Give a font that has ${one ? 'it' : 'them'} in ${where}.`,
    });
  }
  return out;
}
