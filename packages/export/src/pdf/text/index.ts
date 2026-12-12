/*
 * Every line of a flat SVG set before drawing: the faces it needs read,
 * HarfBuzz loaded (only when there is text), each line shaped, and the
 * fonts the page will embed gathered with the glyphs they draw.
 */
import type { XmlElement } from '../../flatten/xml';
import type { FontWriter } from '../document';
import { type PlacedText, textStyles } from '../draw';
import { EmbeddedFont } from '../font/embed';
import type { Sfnt } from '../font/sfnt';
import type { PdfWriter } from '../writer';
import type { FaceBook } from './faces';
import { type FontTable, layoutLine, type MissingChar } from './layout';
import type { HarfBuzz } from './shape';

/** Something said about the text on its way into the PDF. */
export interface TextNote {
  code: 'glyph-missing' | 'font-variable' | 'font-unreadable';
  severity: 'warning';
  message: string;
}

/** The fonts of a file, each face once, in the order lines use them, and
 *  each written once however many pages name it. */
class PageFonts implements FontTable, FontWriter {
  private readonly byFace = new Map<
    Sfnt,
    { font: EmbeddedFont; key: string }
  >();
  private readonly byKey = new Map<string, EmbeddedFont>();
  private readonly written = new Map<string, number>();

  fontOf(face: Sfnt): { font: EmbeddedFont; key: string } {
    let f = this.byFace.get(face);
    if (!f) {
      const font = new EmbeddedFont(face);
      // faces cut from one variable font may share a name: tell them apart
      const taken = [...this.byFace.values()].map(v => v.font.baseName);
      if (taken.includes(font.baseName))
        font.baseName += `-${face.weight}${face.italic ? 'Italic' : ''}`;
      f = { font, key: `font${this.byFace.size}` };
      this.byFace.set(face, f);
      this.byKey.set(f.key, f.font);
    }
    return f;
  }

  faces(): Sfnt[] {
    return [...this.byFace.keys()];
  }

  write(writer: PdfWriter, key: string): number {
    const done = this.written.get(key);
    if (done !== undefined) return done;
    const font = this.byKey.get(key);
    if (!font) throw new Error(`pdf: no font ${key}`);
    const n = font.write(writer);
    this.written.set(key, n);
    return n;
  }
}

/** The language the text reads in, only where its script tells it: `ar`
 *  when the first letter is Arabic, `he` when it is Hebrew. Empty for any
 *  other script, which may be written in many languages, and for a
 *  picture without letters, so no language is claimed. */
function languageOf(lines: readonly string[]): string {
  for (const line of lines)
    for (const ch of line) {
      if (/\p{Script=Arabic}/u.test(ch)) return 'ar';
      if (/\p{Script=Hebrew}/u.test(ch)) return 'he';
      if (/\p{L}/u.test(ch)) return '';
    }
  return '';
}

function textOf(el: XmlElement): string {
  return el.children
    .map(c =>
      c.kind === 'text' ? c.text : c.kind === 'element' ? textOf(c) : ''
    )
    .join('');
}

/** The text of one page, set. */
export interface SetPage {
  layouts: Map<XmlElement, PlacedText>;
  /** The language its text reads in, or empty. */
  lang: string;
  /** `glyph-missing`, when a character of the page has no font. */
  notes: TextNote[];
}

/** The `glyph-missing` note for the characters no font has, if any. */
function missingNote(missing: readonly MissingChar[]): TextNote[] {
  if (!missing.length) return [];
  const chars = [...new Set(missing.map(m => m.ch))];
  const shown = chars
    .slice(0, 12)
    .map(
      c =>
        `${c} (U+${(c.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')})`
    )
    .join(', ');
  return [
    {
      code: 'glyph-missing',
      severity: 'warning',
      message: `No font given has ${chars.length === 1 ? 'the character' : `${chars.length} characters:`} ${shown}${chars.length > 12 ? ', ...' : ''}; ${chars.length === 1 ? 'it is' : 'they are'} drawn as an empty box. Give a font that has ${chars.length === 1 ? 'it' : 'them'} in fallbackFonts.`,
    },
  ];
}

/**
 * Sets every line of each root, one root a page, with one set of fonts
 * for them all, so a face is embedded once with every glyph any page
 * draws. `notes` holds what is said once for the file: a variable font
 * and a font file that could not be read.
 */
export async function setPages(
  roots: readonly XmlElement[],
  book: FaceBook,
  fallbacks: readonly string[],
  hb: () => Promise<HarfBuzz>
): Promise<{ pages: SetPage[]; fonts: FontWriter; notes: TextNote[] }> {
  const fonts = new PageFonts();
  const pages: SetPage[] = [];
  for (const root of roots) {
    const layouts = new Map<XmlElement, PlacedText>();
    const missing: MissingChar[] = [];
    const lines: string[] = [];
    for (const [el, style] of textStyles(root)) {
      lines.push(textOf(el));
      const placed = await layoutLine(
        el,
        style,
        book,
        fallbacks,
        hb,
        fonts,
        missing
      );
      if (placed) layouts.set(el, placed);
    }
    pages.push({
      layouts,
      lang: languageOf(lines),
      notes: missingNote(missing),
    });
  }
  const notes: TextNote[] = [];
  for (const face of fonts.faces())
    if (face.variable)
      notes.push({
        code: 'font-variable',
        severity: 'warning',
        message: `${face.families[0] ?? face.postscriptName} is a variable font; a PDF reader draws its default instance whatever the weight. Give a static file for each weight.`,
      });
  for (const [family, problem] of book.failures)
    notes.push({
      code: 'font-unreadable',
      severity: 'warning',
      message: `A font file of ${family} could not be read (${problem}); its text is drawn in the next font that has it.`,
    });
  return { pages, fonts, notes };
}

/** Sets every line of `root`, a PDF of one page. */
export async function setText(
  root: XmlElement,
  book: FaceBook,
  fallbacks: readonly string[],
  hb: () => Promise<HarfBuzz>
): Promise<{
  layouts: Map<XmlElement, PlacedText>;
  fonts: FontWriter;
  lang: string;
  notes: TextNote[];
}> {
  const set = await setPages([root], book, fallbacks, hb);
  const page = set.pages[0] as SetPage;
  return {
    layouts: page.layouts,
    fonts: set.fonts,
    lang: page.lang,
    notes: [...page.notes, ...set.notes],
  };
}
