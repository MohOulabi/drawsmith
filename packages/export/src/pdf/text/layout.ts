/*
 * A line of SVG text set as a browser sets it, glyph by glyph:
 *
 * 1. its characters, with the family stack each `tspan` names, white
 *    space collapsed as SVG does by default;
 * 2. bidi levels for a left-to-right line (bidi-js, UAX #9); the
 *    flattener wraps a right-to-left line in an isolate, so it keeps the
 *    base direction it had in the page;
 * 3. a face for each character: the first family of the stack, in the
 *    weight and style CSS would pick, with a file that has it, else the
 *    next family, else any face given, else the first face's `.notdef`;
 * 4. runs of one face, one level and one script, each shaped by
 *    HarfBuzz in its direction;
 * 5. the runs put in visual order (UAX #9's rule L2), measured, and
 *    placed by the line's anchor.
 *
 * Drawing writes the glyphs by their codes with their exact positions,
 * and a line whose glyphs do not read back as its text in order (a
 * right-to-left run, a ligature) carries its text as `/ActualText`, so
 * copying it gives the characters in the order they were written.
 */
import bidiFactory from 'bidi-js';
import { splitTop } from '../../flatten/css';
import { attr, type XmlElement } from '../../flatten/xml';
import type { Content, PlacedText, Resources, TextStyle } from '../draw';
import type { EmbeddedFont } from '../font/embed';
import type { Sfnt } from '../font/sfnt';
import { num, text as pdfText } from '../format';
import type { FaceBook } from './faces';
import { type HarfBuzz, type ShapedGlyph, shaperOf } from './shape';

const bidi = bidiFactory();

/** How far an italic run is leant where its face has no italic: as the
 *  flattener leans a line and a browser leans an upright face. */
const SLANT = 0.25;

/** Where a face draws a line under and through its text and how thick,
 *  in font units above the baseline: from `post` and `OS/2`, else a
 *  twentieth of the em under and a third of it through. */
function decorationOf(face: Sfnt): {
  underline: number;
  underlineSize: number;
  strike: number;
  strikeSize: number;
} {
  const view = new DataView(
    face.file.buffer,
    face.file.byteOffset,
    face.file.byteLength
  );
  const post = face.tables.get('post');
  const os2 = face.tables.get('OS/2');
  const em = face.upem;
  const underlineSize =
    (post && view.getInt16(post.offset + 10)) || Math.round(em / 20);
  const strikeSize =
    (os2 && os2.length >= 30 && view.getInt16(os2.offset + 26)) ||
    underlineSize;
  return {
    underline: (post && view.getInt16(post.offset + 8)) || -Math.round(em / 10),
    underlineSize,
    strike:
      (os2 && os2.length >= 30 && view.getInt16(os2.offset + 28)) ||
      Math.round(em / 3.5),
    strikeSize,
  };
}

/** Characters that steer bidi and draw nothing. */
const BIDI_CONTROLS = /[؜‎‏‪-‮⁦-⁩]/;
/** Characters that join a cluster to the one before it: marks, joiners
 *  and variation selectors. */
const JOINS_BEFORE =
  /\p{M}|\u200c|\u200d|[\ufe00-\ufe0f]|[\u{e0100}-\u{e01ef}]/u;

const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Arabic}/u, 'Arab'],
  [/\p{Script=Latin}/u, 'Latn'],
  [/\p{Script=Greek}/u, 'Grek'],
  [/\p{Script=Cyrillic}/u, 'Cyrl'],
  [/\p{Script=Hebrew}/u, 'Hebr'],
];
const ARABIC_EXT = /\p{Script_Extensions=Arabic}/u;
const WEAK = /[\p{Script=Common}\p{Script=Inherited}]/u;

/** ISO 15924 script of one character, '' for Common and Inherited, as
 *  the engine's measurer itemises text. */
function scriptOf(ch: string): string {
  for (const [re, tag] of SCRIPTS) if (re.test(ch)) return tag;
  if (ARABIC_EXT.test(ch)) return 'Arab';
  if (WEAK.test(ch)) return '';
  return 'Zzzz';
}

/** One character of a line, with where it is and what sets it. */
interface Char {
  ch: string;
  cp: number;
  /** Its index in the line's text, in UTF-16 units. */
  at: number;
  family: string;
  look: Look;
  level: number;
  script: string;
  face?: Sfnt;
}

/** How a stretch of a line is set beyond its family: what its `tspan`
 *  and its `a` say, over the line's own. */
interface Look {
  weight: number;
  italic: boolean;
  size: number;
  /** Its own colour, as written; absent: the line's. */
  fill?: string;
  under: boolean;
  strike: boolean;
  href?: string;
}

function sameLook(a: Look, b: Look): boolean {
  return (
    a.weight === b.weight &&
    a.italic === b.italic &&
    a.size === b.size &&
    a.fill === b.fill &&
    a.under === b.under &&
    a.strike === b.strike &&
    a.href === b.href
  );
}

/** A look with what `el` says over it. */
function lookOf(el: XmlElement, over: Look): Look {
  const out = { ...over };
  const weight = attr(el, 'font-weight');
  if (weight !== undefined) out.weight = weightOf(weight);
  const style = attr(el, 'font-style');
  if (style !== undefined)
    out.italic = style === 'italic' || style === 'oblique';
  const size = Number.parseFloat(attr(el, 'font-size') ?? '');
  if (size > 0) out.size = size;
  const fill = attr(el, 'fill');
  if (fill !== undefined) out.fill = fill;
  const lines = attr(el, 'text-decoration');
  if (lines !== undefined) {
    out.under = lines.includes('underline');
    out.strike = lines.includes('line-through');
  }
  const href = attr(el, 'href') ?? attr(el, 'xlink:href');
  if (el.name === 'a' && href !== undefined) out.href = href;
  return out;
}

/** A shaped run: its face, its look and glyphs in drawing order. */
interface Run {
  face: Sfnt;
  look: Look;
  level: number;
  glyphs: ShapedGlyph[];
}

/** What a line set gives for its fonts: the embedded font of a face. */
export interface FontTable {
  fontOf(face: Sfnt): { font: EmbeddedFont; key: string };
}

/** A character no face draws, for the warning. */
export interface MissingChar {
  ch: string;
  family: string;
}

function unquote(name: string): string {
  const t = name.trim();
  return /^(['"]).*\1$/.test(t) ? t.slice(1, -1).replace(/\\(.)/g, '$1') : t;
}

/** The families of a `font-family` value, in order. */
export function familyList(value: string): string[] {
  return splitTop(value, ',')
    .map(unquote)
    .filter(f => f.length > 0);
}

/** The characters of a text element, with the family and the look each
 *  is set in, white space collapsed as SVG does without `xml:space`. */
function charactersOf(
  el: XmlElement,
  family: string,
  base: Look
): { text: string; families: string[]; looks: Look[] } {
  let text = '';
  const families: string[] = [];
  const looks: Look[] = [];
  const walk = (node: XmlElement, fam: string, look: Look): void => {
    for (const c of node.children)
      if (c.kind === 'text') {
        for (const u of c.text.replace(/[\n\r\t]/g, ' ')) {
          if (u === ' ' && (text === '' || text.endsWith(' '))) continue;
          text += u;
          for (let i = 0; i < u.length; i++) {
            families.push(fam);
            looks.push(look);
          }
        }
      } else if (c.kind === 'element' && (c.name === 'tspan' || c.name === 'a'))
        walk(c, attr(c, 'font-family') ?? fam, lookOf(c, look));
  };
  walk(el, family, lookOf(el, base));
  while (text.endsWith(' ')) {
    text = text.slice(0, -1);
    families.pop();
    looks.pop();
  }
  return { text, families, looks };
}

/** The weight a `font-weight` names. */
function weightOf(value: string): number {
  if (value === 'bold' || value === 'bolder') return 700;
  if (value === 'normal' || value === 'lighter') return 400;
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 400;
}

/** HarfBuzz features from `font-feature-settings`, such as `-calt`. */
function featuresOf(value: string): string[] {
  const out: string[] = [];
  for (const part of splitTop(value, ',')) {
    const m = /^\s*(['"])(\w{4})\1\s*(on|off|\d+)?\s*$/.exec(part);
    if (!m) continue;
    const v =
      m[3] === undefined || m[3] === 'on'
        ? 1
        : m[3] === 'off'
          ? 0
          : Number(m[3]);
    out.push(`${m[2]}=${v}`);
  }
  return out;
}

/** Whether a line's glyphs read back as its text, glyph by glyph in
 *  order: then `/ToUnicode` alone gives the text. */
function readsInOrder(runs: readonly Run[], chars: readonly Char[]): boolean {
  let next = 0;
  for (const run of runs) {
    if (run.level % 2 === 1) return false;
    for (const g of run.glyphs) {
      const c = chars[next];
      if (!c || c.at !== g.cluster) return false;
      next++;
    }
  }
  return next === chars.length;
}

/**
 * Sets one text element. Gives undefined for a line with nothing to
 * draw. `missing` gathers characters no face has.
 */
export async function layoutLine(
  el: XmlElement,
  style: TextStyle,
  book: FaceBook,
  fallbacks: readonly string[],
  hb: () => Promise<HarfBuzz>,
  fonts: FontTable,
  missing: MissingChar[]
): Promise<PlacedText | undefined> {
  const size = style.size;
  if (!(size > 0)) return undefined;
  const lineLook: Look = {
    weight: weightOf(style.weight),
    italic: style.style === 'italic' || style.style === 'oblique',
    size,
    under: false,
    strike: false,
  };
  const { text, families, looks } = charactersOf(el, style.family, lineLook);
  if (!text.trim()) return undefined;
  const { levels } = bidi.getEmbeddingLevels(text, 'ltr');
  const chars: Char[] = [];
  let at = 0;
  for (const ch of text) {
    const here = at;
    at += ch.length;
    if (BIDI_CONTROLS.test(ch)) continue;
    chars.push({
      ch,
      cp: ch.codePointAt(0) as number,
      at: here,
      family: families[here] as string,
      look: looks[here] as Look,
      level: levels[here] ?? 0,
      script: scriptOf(ch),
    });
  }
  if (chars.length === 0) return undefined;
  // a face for each character
  const firstFace = async (
    stack: readonly string[],
    { weight, italic }: Look
  ): Promise<Sfnt | undefined> => {
    for (const f of stack)
      for (const s of book.facesFor(f, weight, italic)) {
        const face = await book.load(s);
        if (face) return face;
      }
    return undefined;
  };
  const faceFor = async (
    c: Char,
    stack: readonly string[]
  ): Promise<Sfnt | undefined> => {
    const { weight, italic } = c.look;
    for (const f of [...stack, ...fallbacks])
      for (const s of book.facesFor(f, weight, italic)) {
        const face = await book.covers(s, c.cp);
        if (face) return face;
      }
    return undefined;
  };
  let previous: Char | undefined;
  for (const c of chars) {
    const stack = familyList(c.family);
    /* A mark or joiner goes with the character before it, in its face,
       unless it begins a stretch of another look: a joiner written at the
       edge of a run joins the letters of that run's own face. */
    if (
      previous?.face &&
      JOINS_BEFORE.test(c.ch) &&
      sameLook(previous.look, c.look)
    )
      c.face = previous.face;
    else {
      const face = await faceFor(c, stack);
      if (face) c.face = face;
      else if (c.ch !== ' ') {
        const first = await firstFace([...stack, ...fallbacks], c.look);
        if (!first) return undefined;
        c.face = first;
        missing.push({ ch: c.ch, family: stack[0] ?? '' });
      } else c.face = await firstFace([...stack, ...fallbacks], c.look);
    }
    if (!c.face) return undefined;
    previous = c;
  }
  // a weak character takes the script of the run it sits in
  let lastScript = '';
  for (const c of chars) {
    if (c.script === '') c.script = lastScript;
    else lastScript = c.script;
  }
  const firstStrong = chars.find(c => c.script !== '')?.script ?? '';
  for (const c of chars) if (c.script === '') c.script = firstStrong;
  // runs of one face, one level and one script, in logical order
  const harfbuzz = await hb();
  const features = featuresOf(style.features);
  const runs: Run[] = [];
  let start = 0;
  for (let i = 1; i <= chars.length; i++) {
    const a = chars[start] as Char;
    const b = chars[i];
    if (
      b &&
      b.face === a.face &&
      b.level === a.level &&
      b.script === a.script &&
      sameLook(b.look, a.look)
    )
      continue;
    const slice = chars.slice(start, i);
    const face = a.face as Sfnt;
    const script = a.script === 'Zzzz' ? '' : a.script;
    runs.push({
      face,
      look: a.look,
      level: a.level,
      glyphs: shaperOf(harfbuzz, face).shape(
        slice.map(c => ({ cp: c.cp, at: c.at })),
        a.level % 2 === 1,
        script,
        features
      ),
    });
    start = i;
  }
  // visual order: reverse every stretch at or above each odd level
  const visual = [...runs];
  const top = Math.max(...visual.map(r => r.level));
  const lowestOdd = Math.min(
    ...visual.map(r => r.level).filter(l => l % 2 === 1),
    top + 1
  );
  for (let level = top; level >= lowestOdd; level--)
    for (let i = 0; i < visual.length; ) {
      if ((visual[i] as Run).level < level) {
        i++;
        continue;
      }
      let j = i;
      while (j < visual.length && (visual[j] as Run).level >= level) j++;
      const part = visual.slice(i, j).reverse();
      visual.splice(i, j - i, ...part);
      i = j;
    }
  // the text each cluster stands for, for /ToUnicode
  const clusterText = new Map<number, string>();
  const starts = [
    ...new Set(runs.flatMap(r => r.glyphs.map(g => g.cluster))),
  ].sort((p, q) => p - q);
  starts.forEach((s, i) => {
    const end = starts[i + 1] ?? text.length;
    clusterText.set(
      s,
      text.slice(s, end).replace(new RegExp(BIDI_CONTROLS.source, 'g'), '')
    );
  });
  let width = 0;
  for (const r of visual)
    for (const g of r.glyphs) width += (g.advance * r.look.size) / r.face.upem;
  const x = Number.parseFloat(attr(el, 'x') ?? '0') || 0;
  const y = Number.parseFloat(attr(el, 'y') ?? '0') || 0;
  const left =
    style.anchor === 'middle'
      ? x - width / 2
      : style.anchor === 'end'
        ? x - width
        : x;
  let ascent = 0;
  let descent = 0;
  for (const r of visual) {
    ascent = Math.max(ascent, (r.face.ascent * r.look.size) / r.face.upem);
    descent = Math.max(descent, (-r.face.descent * r.look.size) / r.face.upem);
  }
  /* Where each run starts and ends along the line, for its lines and its
     link. */
  const spans: { run: Run; from: number; to: number }[] = [];
  let along = left;
  for (const r of visual) {
    const from = along;
    for (const g of r.glyphs) along += (g.advance * r.look.size) / r.face.upem;
    spans.push({ run: r, from, to: along });
  }
  const links = spans
    .filter(p => p.run.look.href !== undefined && p.to > p.from)
    .map(({ run, from, to }) => {
      const k = run.look.size / run.face.upem;
      const top = y - run.face.ascent * k;
      const bottom = y - run.face.descent * k;
      return {
        href: run.look.href as string,
        corners: [
          [from, top],
          [to, top],
          [from, bottom],
          [to, bottom],
        ] as [number, number][],
      };
    });
  const actual = readsInOrder(visual, chars)
    ? undefined
    : chars.map(c => c.ch).join('');
  // record what each font draws: a cluster's text goes to its widest
  // glyph, the base, and its dots and marks stand for nothing
  const base = new Map<number, ShapedGlyph>();
  for (const r of visual)
    for (const g of r.glyphs) {
      const b = base.get(g.cluster);
      if (!b || g.advance > b.advance) base.set(g.cluster, g);
    }
  const placed = visual.map(r => {
    const { font, key } = fonts.fontOf(r.face);
    const codes = r.glyphs.map(g =>
      font.code(
        g.glyph,
        base.get(g.cluster) === g ? (clusterText.get(g.cluster) ?? '') : ''
      )
    );
    return { run: r, font, key, codes };
  });
  return {
    width,
    corners: [
      [left, y - ascent],
      [left + width, y - ascent],
      [left, y + descent],
      [left + width, y + descent],
    ],
    ...(links.length > 0 ? { links } : {}),
    draw(out: Content, resources: Resources, color: (css?: string) => string) {
      if (actual !== undefined)
        out.op(`/Span <</ActualText ${pdfText(actual)}>> BDC`);
      out.op('BT');
      let pen = left;
      // where the reader puts the next glyph
      let cursor = Number.NaN;
      let lineY = Number.NaN;
      let current = '';
      let paint = color();
      let lean = 0;
      let items: string[] = [];
      const flush = (): void => {
        if (items.length) out.op(`[${items.join(' ')}] TJ`);
        items = [];
      };
      for (const { run, font, key, codes } of placed) {
        const runSize = run.look.size;
        const k = runSize / run.face.upem;
        const name = `${resources.font(key)} ${num(runSize)}`;
        if (name !== current) {
          flush();
          out.op(`/${name} Tf`);
          current = name;
        }
        const ink = color(run.look.fill);
        if (ink !== paint) {
          flush();
          out.op(ink);
          paint = ink;
        }
        /* An italic run with no italic face is leant as a browser leans
           the upright face, a quarter of the height above the baseline. */
        const slant = run.look.italic && !run.face.italic ? SLANT : 0;
        if (slant !== lean) {
          flush();
          lean = slant;
          lineY = Number.NaN;
        }
        run.glyphs.forEach((g, i) => {
          const gx = pen + g.dx * k;
          const gy = y - g.dy * k;
          if (gy !== lineY || !(Math.abs(gx - cursor) < 50 * runSize)) {
            flush();
            out.op(`1 0 ${num(lean)} -1 ${num(gx)} ${num(gy)} Tm`);
            cursor = gx;
            lineY = gy;
          } else if (Math.abs(gx - cursor) > 1e-9) {
            items.push(num((-(gx - cursor) * 1000) / runSize));
            cursor = gx;
          }
          const code = codes[i] as number;
          items.push(`<${code.toString(16).padStart(4, '0')}>`);
          cursor += (font.width(g.glyph) * runSize) / 1000;
          pen += g.advance * k;
        });
      }
      flush();
      out.op('ET');
      if (actual !== undefined) out.op('EMC');
      // lines under and through runs, from each face's own measures
      for (const { run, from, to } of spans) {
        if (!(run.look.under || run.look.strike) || to <= from) continue;
        const k = run.look.size / run.face.upem;
        const m = decorationOf(run.face);
        out.op(color(run.look.fill));
        for (const [on, at, thick] of [
          [run.look.under, m.underline, m.underlineSize],
          [run.look.strike, m.strike, m.strikeSize],
        ] as const)
          if (on)
            out.op(
              `${num(from)} ${num(y - at * k - (thick * k) / 2)} ${num(to - from)} ${num(thick * k)} re f`
            );
      }
    },
  };
}
