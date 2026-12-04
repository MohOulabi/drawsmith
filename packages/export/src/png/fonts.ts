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
   *  `glyph-missing`: a character no font given has, drawn as an empty
   *  box. Stable across versions. */
  code: 'font-unreadable' | 'glyph-missing';
  /** A sentence for people and models. Not stable. */
  message: string;
}

/** A font a host gave, with what a warning calls it: its path, or where
 *  its bytes were given. */
export interface NamedFont {
  font: string | Uint8Array;
  name: string;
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
    for (const face of family.faces)
      for (const font of face.files ?? [])
        out.push({
          font,
          name:
            typeof font === 'string'
              ? font
              : `a file of the font set's ${family.name}`,
        });
  return out;
}

/** The warning for a font left out. */
export function unreadable(name: string, why: string): PngWarning {
  return {
    from: 'png',
    code: 'font-unreadable',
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

/**
 * The `glyph-missing` warning for the characters of a flat SVG's text
 * that none of `faces` has, if any. `where` names the option a font for
 * them goes in.
 */
export function missingGlyphs(
  svg: string,
  faces: readonly Sfnt[],
  where: string
): PngWarning | undefined {
  const chars = new Set<string>();
  for (const node of parseXml(svg))
    if (node.kind === 'element') walk(node, chars);
  const missing = [...chars].filter(
    ch =>
      !DRAWS_NOTHING.test(ch) &&
      !faces.some(f => f.glyphOf(ch.codePointAt(0) as number) !== 0)
  );
  if (missing.length === 0) return undefined;
  const one = missing.length === 1;
  const shown = missing
    .slice(0, 12)
    .map(
      c =>
        `${c} (U+${(c.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')})`
    )
    .join(', ');
  return {
    from: 'png',
    code: 'glyph-missing',
    message: `No font given has ${one ? 'the character' : `${missing.length} characters:`} ${shown}${missing.length > 12 ? ', ...' : ''}; ${one ? 'it is' : 'they are'} drawn as an empty box. Give a font that has ${one ? 'it' : 'them'} in ${where}.`,
  };
}
