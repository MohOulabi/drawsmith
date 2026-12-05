// Text measurement over metric tables. Pure arithmetic: no DOM, no canvas,
// no WASM, no Node built-ins; the same code gives the same numbers in Node,
// Bun, workers and browsers.
import {
  decodeTable,
  JT_BREAK,
  JT_CAUSING,
  JT_DUAL,
  JT_RIGHT,
  JT_TRANSPARENT,
  LAM,
  LAM_ALEF,
  LIGATURE_BASE,
  MARK,
  type MetricTable,
  SCRIPT_ARABIC,
} from './format';
import { roundPx, snapWeight } from './rules';
import type { FaceData, FontMetrics, TextMeasurer, TextStyle } from './types';
import { CJK, GRAPHEMES } from './wrap';

/** Widths of text no table covers, in em. Deterministic, but estimates: the
 *  glyphs come from whatever font the viewer's system has. */
export interface Fallback {
  /** one emoji grapheme (Apple Color Emoji is 1.29 em at 14 px) */
  emoji: number;
  /** one CJK ideograph, kana or hangul syllable */
  cjk: number;
  /** any other character */
  other: number;
}

/** Options for `createTableMeasurer`. */
export interface TableMeasurerOptions {
  /** The widths, in em, of text no table covers; what is not given keeps
   *  its default. */
  fallback?: Partial<Fallback>;
  /** overrides the id derived from the tables */
  id?: string;
}

interface Font {
  t: MetricTable;
  index: Map<number, number>;
  lam: number;
  /** alef index -> lam-alef unit index */
  lamAlef: Map<number, number>;
}

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const EMOJI_HINT =
  /[\u200d\ufe0f\u20e3\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
const EMOJI_GRAPHEME =
  /[\ufe0f\u20e3\p{Regional_Indicator}\p{Emoji_Modifier}]|\p{Extended_Pictographic}\u200d/u;
const ZERO_WIDTH = /[\p{Cc}\p{Cf}\p{Mn}\p{Me}]/u;

function loadFont(data: string): Font {
  const t = decodeTable(data);
  const index = new Map<number, number>();
  for (let i = 0; i < t.cps.length; i++) index.set(t.cps[i], i);
  const lamAlef = new Map<number, number>();
  LAM_ALEF.forEach((a, k) => {
    const ai = index.get(a);
    const li = index.get(LIGATURE_BASE + k);
    if (ai !== undefined && li !== undefined) lamAlef.set(ai, li);
  });
  return { t, index, lam: index.get(LAM) ?? -1, lamAlef };
}

/** Stands in a run for a zero width joiner its font has no glyph for: it
 *  causes joining, has no advance and takes part in no pair. */
const ZWJ_UNIT = 0x7fffffff;
const ZWJ = 0x200d;

/** Font units of a Latin, Greek, Cyrillic or weak run: advances plus pair
 *  kerning between neighbours, skipping combining marks. */
function kernedUnits(t: MetricTable, idx: number[]): number {
  const k = t.kern;
  let sum = 0;
  let prev = -1;
  for (const i of idx) {
    if (i === ZWJ_UNIT) continue;
    sum += t.adv[i] as number;
    if (t.kind[i] & MARK) continue;
    if (prev >= 0) {
      const l = k.left[prev] as number;
      const r = k.right[i] as number;
      if (l && r) sum += k.matrix[l * k.nRight + r] as number;
    }
    prev = i;
  }
  return sum;
}

/** Font units of an Arabic run: lam followed by an alef (marks between are
 *  allowed) becomes one unit; each unit takes the form its neighbours'
 *  joining types call for (transparent marks are skipped); a pair correction
 *  is added between consecutive units. */
function arabicUnits(f: Font, input: number[]): number {
  const t = f.t;
  const ar = t.arabic as NonNullable<MetricTable['arabic']>;
  const joining = ar.joining;
  const jt = (i: number | undefined): number | undefined =>
    i === ZWJ_UNIT ? JT_CAUSING : joining[i as number];
  const idx: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const c = input[i] as number;
    let j = i + 1;
    if (c === f.lam) while (jt(input[j]) === JT_TRANSPARENT) j++;
    const lig = c === f.lam ? f.lamAlef.get(input[j] as number) : undefined;
    if (lig === undefined) idx.push(c);
    else {
      idx.push(lig, ...input.slice(i + 1, j));
      i = j;
    }
  }
  const joinsLeft = (i: number) => {
    const j = jt(i);
    return j === JT_DUAL || j === JT_CAUSING;
  };
  const joinsRight = (i: number) => {
    const j = jt(i);
    return j === JT_RIGHT || j === JT_DUAL || j === JT_CAUSING;
  };
  // transparent marks and ZWNJ are skipped when pairing units; ZWNJ also
  // stops the two units around it from joining
  const skip = (i: number | undefined) =>
    jt(i) === JT_TRANSPARENT || jt(i) === JT_BREAK;
  let sum = 0;
  let prev = -1;
  let prevOuter = 0;
  let broken = false;
  for (let k = 0; k < idx.length; k++) {
    const i = idx[k] as number;
    sum += skip(i) ? (ar.forms[i * 4] as number) : 0;
    if (skip(i)) {
      broken ||= jt(i) === JT_BREAK;
      continue;
    }
    let x = k + 1;
    let nextBroken = false;
    for (; skip(idx[x]); x++) nextBroken ||= jt(idx[x]) === JT_BREAK;
    const next = idx[x];
    const both = prev >= 0 && joinsLeft(prev) && joinsRight(i);
    const jp = both && !broken;
    const jx =
      next !== undefined && !nextBroken && joinsLeft(i) && joinsRight(next);
    if (i === ZWJ_UNIT) {
      prev = i;
      prevOuter = jp ? 1 : 0;
      broken = false;
      continue;
    }
    sum += ar.forms[i * 4 + (jp && jx ? 3 : jx ? 2 : jp ? 1 : 0)] as number;
    if (prev >= 0 && prev !== ZWJ_UNIT) {
      const P = both && broken ? ar.broken : ar.pairs;
      const l = P.left[2 * prev + prevOuter] as number;
      const r = P.right[2 * i + (jx ? 1 : 0)] as number;
      if (l && r) sum += P.matrix[l * P.nRight + r] as number;
    }
    prev = i;
    prevOuter = jp ? 1 : 0;
    broken = false;
  }
  return sum;
}

/** FNV-1a over UTF-16 code units, 8 hex digits. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** A deterministic measurer over metric tables. Faces are decoded the first
 *  time a style asks for them. A style's face is chosen as CSS Fonts 4 does:
 *  family (unknown = the first face's; `hasFamily` and `covers` say when
 *  that happened), then italic or not (the other style
 *  if none matches, as a browser synthesises an oblique), then weight
 *  (snapWeight). Text is split into font runs (the first table of the face
 *  that has a character) and script runs (weak characters join the run they
 *  sit in, or the first strong one when they lead), as Chrome and HarfBuzz
 *  itemise. Text outside every table is estimated with `fallback`. */
export function createTableMeasurer(
  faces: readonly FaceData[],
  options: TableMeasurerOptions = {}
): TextMeasurer {
  const fb: Fallback = { emoji: 1.29, cjk: 1, other: 0.6, ...options.fallback };
  // CSS matches family names without regard to case
  const known = (family = faces[0]?.family ?? ''): boolean =>
    faces.some(f => f.family.toLowerCase() === family.toLowerCase());
  const decoded = new Map<FaceData, Font[]>();
  const chosen = new Map<string, Font[]>();
  let estimated = false;

  function fontsFor(style: TextStyle): Font[] {
    const key = `${style.family}|${!!style.italic}|${style.weight}`;
    let fonts = chosen.get(key);
    if (!fonts) {
      const wanted = style.family?.toLowerCase();
      let set = faces.filter(f => f.family.toLowerCase() === wanted);
      if (!set.length) set = faces.filter(f => f.family === faces[0]?.family);
      const styled = set.filter(f => f.italic === !!style.italic);
      if (styled.length) set = styled;
      const w = snapWeight(
        style.weight ?? 400,
        set.map(f => f.weight)
      );
      const face = set.find(f => f.weight === w);
      if (!face) throw new Error('no faces');
      fonts = decoded.get(face);
      if (!fonts) {
        fonts = face.tables.map(loadFont);
        decoded.set(face, fonts);
      }
      chosen.set(key, fonts);
    }
    return fonts;
  }

  function measureRaw(input: string, style: TextStyle): number {
    // HarfBuzz composes a base and its marks when the font has the composed
    // character (e + U+0301 is drawn as é, with é's kerning); NFC does the same
    const text = input.normalize('NFC');
    const fonts = fontsFor(style);
    const size = style.size;
    let px = 0;
    let runFont: Font | undefined;
    let run: number[] = [];
    let pending = '';
    estimated = false;
    const flush = () => {
      if (!runFont || !run.length) return;
      const f = runFont;
      const t = f.t;
      // weak characters take the script before them; leading ones the first
      // strong script after them (or none)
      const first = run.find(i => t.kind[i] & 7);
      let cur = first === undefined ? 0 : t.kind[first] & 7;
      let start = 0;
      for (let k = 0; k <= run.length; k++) {
        const s = k < run.length ? t.kind[run[k] as number] & 7 : -1;
        if (s && s !== cur) {
          const part = run.slice(start, k);
          const units =
            cur === SCRIPT_ARABIC && t.arabic
              ? arabicUnits(f, part)
              : kernedUnits(t, part);
          px += (units * size) / t.upem;
          cur = s;
          start = k;
        }
      }
      run = [];
    };
    const flushPending = () => {
      if (!pending) return;
      for (const { segment } of GRAPHEMES.segment(pending)) {
        estimated = true;
        if (EMOJI.test(segment)) px += fb.emoji * size;
        else if (CJK.test(segment)) px += fb.cjk * size;
        else if (!ZERO_WIDTH.test(segment)) px += fb.other * size;
      }
      pending = '';
    };
    const lookup = (cp: number): [Font, number] | undefined => {
      for (const f of fonts) {
        const i = f.index.get(cp);
        if (i !== undefined) return [f, i];
      }
    };
    // A zero width joiner causes joining in the font of the Arabic letters
    // it stands by, never in another font that has a glyph for it: it
    // stays in the run before it, and one with no run before it waits for
    // the letter after it.
    let joiner = false;
    const add = (ch: string) => {
      const cp = ch.codePointAt(0) as number;
      if (cp === ZWJ) {
        if (runFont?.t.arabic && !pending) {
          run.push(runFont.index.get(cp) ?? ZWJ_UNIT);
          return;
        }
        if (!runFont && !pending) {
          joiner = true;
          return;
        }
      }
      const hit = lookup(cp);
      if (joiner) {
        joiner = false;
        if (hit?.[0].t.arabic) {
          flushPending();
          if (hit[0] !== runFont) {
            flush();
            runFont = hit[0];
          }
          run.push(hit[0].index.get(ZWJ) ?? ZWJ_UNIT);
        }
      }
      if (!hit) {
        flush();
        pending += ch;
        return;
      }
      flushPending();
      if (hit[0] !== runFont) {
        flush();
        runFont = hit[0];
      }
      run.push(hit[1]);
    };
    if (EMOJI_HINT.test(text)) {
      // emoji presentation is decided per grapheme: VS16, keycaps, flags,
      // skin tones and ZWJ sequences go to the emoji font even when a text
      // font has the base character
      for (const { segment } of GRAPHEMES.segment(text)) {
        const first = segment.codePointAt(0) as number;
        if (
          EMOJI_GRAPHEME.test(segment) ||
          (EMOJI.test(String.fromCodePoint(first)) && !lookup(first))
        ) {
          flush();
          flushPending();
          estimated = true;
          px += fb.emoji * size;
        } else for (const ch of segment) add(ch);
      }
    } else for (const ch of text) add(ch);
    flush();
    flushPending();
    return px;
  }

  return {
    id:
      options.id ??
      `tables:${fnv1a(
        faces
          .map(f => [f.family, f.weight, f.italic, ...f.tables].join())
          .join()
      )}`,
    deterministic: true,
    measure(text: string, style: TextStyle): number {
      return roundPx(measureRaw(text, style));
    },
    metrics(style: TextStyle): FontMetrics {
      const t = (fontsFor(style)[0] as Font).t;
      const px = (u: number) => roundPx((u * style.size) / t.upem);
      return {
        ascent: px(t.ascender),
        descent: px(-t.descender),
        lineGap: px(t.lineGap),
      };
    },
    covers(text: string, style: TextStyle): boolean {
      measureRaw(text, style);
      return !estimated && known(style.family);
    },
    hasFamily: known,
  };
}
