/*
 * Fonts for an SVG drawn as an image. A browser draws an SVG given to an
 * <img> (or to a canvas through one) as a separate document that sees
 * none of the page's stylesheets or web fonts, and loads nothing from the
 * network. The faces it needs travel inside it, as data in a <style>.
 */

/** One font face to embed. */
export interface FontFaceSource {
  /** The family the SVG names. */
  family: string;
  /** The face's weight, as CSS writes it, or the least and the most
   *  weight of a variable face (CSS's `font-weight: 100 900`). Absent:
   *  400. */
  weight?: number | readonly [number, number];
  /** Absent: `normal`. */
  style?: 'normal' | 'italic';
  /** The font: a URL to fetch, or its bytes. */
  src: string | ArrayBuffer | Uint8Array;
  /** The characters to draw from it, as a CSS `unicode-range`, for a face
   *  split over several files. Absent: all it has. */
  unicodeRange?: string;
  /** Embed it whatever weight the SVG draws in, for a face of the host's
   *  own the browser snaps the weights to. */
  always?: boolean;
}

/** The faces an SVG uses: each family it names with the weights and
 *  styles it draws in, and the characters it draws. */
export interface UsedFaces {
  families: Set<string>;
  /** `400`, `600 italic`, ... */
  faces: Set<string>;
  /** Every character of the SVG's text, by code point. */
  chars: Set<number>;
}

function unquote(name: string): string {
  const t = name.trim();
  return /^(['"]).*\1$/.test(t) ? t.slice(1, -1) : t;
}

/**
 * What a flat SVG draws text in. The flattener writes every weight as a
 * number and every family by name, so their attributes say it all;
 * weights inherit, so 400 and every weight written are taken, upright
 * and, when anything is italic, italic.
 */
export function usedFaces(svg: string): UsedFaces {
  const families = new Set<string>();
  /* As an attribute, or as a declaration in a style attribute. */
  for (const m of svg.matchAll(/font-family(?:="([^"]*)"|\s*:\s*([^;"]*))/g))
    for (const f of (m[1] ?? m[2] ?? '')
      .replace(/&apos;|&#39;/g, "'")
      .split(','))
      if (f.trim()) families.add(unquote(f));
  const weights = new Set<string>(['400']);
  for (const m of svg.matchAll(/font-weight(?:="(\d+)"|\s*:\s*(\d+))/g))
    weights.add((m[1] ?? m[2]) as string);
  const italic = /font-style(?:="|\s*:\s*)(?:italic|oblique)/.test(svg);
  const faces = new Set<string>();
  for (const w of weights) {
    faces.add(w);
    if (italic) faces.add(`${w} italic`);
  }
  const chars = new Set<number>();
  for (const m of svg.matchAll(/>([^<]+)</g))
    for (const c of decodeText(m[1] as string))
      chars.add(c.codePointAt(0) ?? 0);
  return { families, faces, chars };
}

/** Text between tags as it reads: the entities XML writes, decoded. */
function decodeText(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
    const name = (e as string).toLowerCase();
    if (name.startsWith('#x'))
      return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith('#'))
      return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as const)[
      name as 'amp'
    ];
  });
}

/** The code point ranges a CSS `unicode-range` names, each `[first,
 *  last]`; `U+4??` is `U+400-4FF`. Anything it cannot read is passed
 *  over. */
export function readUnicodeRange(range: string): [number, number][] {
  const out: [number, number][] = [];
  for (const part of range.split(',')) {
    const m = /^\s*u\+([\da-f?]{1,6})(?:-([\da-f]{1,6}))?\s*$/i.exec(part);
    if (!m) continue;
    const a = m[1] as string;
    if (a.includes('?')) {
      out.push([
        Number.parseInt(a.replace(/\?/g, '0'), 16),
        Number.parseInt(a.replace(/\?/g, 'f'), 16),
      ]);
      continue;
    }
    const first = Number.parseInt(a, 16);
    out.push([first, m[2] ? Number.parseInt(m[2], 16) : first]);
  }
  return out;
}

/** Whether a face drawn for `range` draws any of `chars`: a face split
 *  by script is embedded only for the scripts the SVG uses. */
export function coversAny(
  range: string | undefined,
  chars: ReadonlySet<number>
): boolean {
  if (range === undefined) return true;
  const ranges = readUnicodeRange(range);
  if (!ranges.length) return true;
  for (const c of chars)
    for (const [a, b] of ranges) if (c >= a && c <= b) return true;
  return false;
}

/** Whether a face of `weight` (one, or a variable face's range) and
 *  `style` draws any face `used` names. */
export function drawsUsed(
  weight: FontFaceSource['weight'],
  style: 'normal' | 'italic',
  used: UsedFaces
): boolean {
  if (typeof weight !== 'object')
    return used.faces.has(faceKey(weight ?? 400, style));
  const [least, most] = weight;
  for (const key of used.faces) {
    const [w, s] = key.split(' ');
    if ((s === 'italic') !== (style === 'italic')) continue;
    const n = Number(w);
    if (n >= least && n <= most) return true;
  }
  return false;
}

/** The key `usedFaces` gives a face. */
export function faceKey(weight: number, style: 'normal' | 'italic'): string {
  return style === 'italic' ? `${weight} italic` : String(weight);
}

/** A face's file type for `format()`, from its first bytes. */
export function fontFormat(bytes: Uint8Array): string {
  const tag = String.fromCharCode(...bytes.subarray(0, 4));
  if (tag === 'wOF2') return 'woff2';
  if (tag === 'wOFF') return 'woff';
  if (tag === 'OTTO') return 'opentype';
  return 'truetype';
}

/** Bytes as base64, a chunk at a time. */
export function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

function quoteCss(name: string): string {
  return `'${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** One `@font-face` rule with the font as data. */
export function faceRule(
  family: string,
  weight: number | readonly [number, number],
  style: 'normal' | 'italic',
  bytes: Uint8Array,
  unicodeRange?: string
): string {
  const format = fontFormat(bytes);
  const mime =
    format === 'opentype' ? 'otf' : format === 'truetype' ? 'ttf' : format;
  const weights =
    typeof weight === 'object' ? `${weight[0]} ${weight[1]}` : weight;
  return (
    `@font-face{font-family:${quoteCss(family)};` +
    `src:url(data:font/${mime};base64,${base64(bytes)}) format('${format}');` +
    `font-weight:${weights};font-style:${style}` +
    (unicodeRange ? `;unicode-range:${unicodeRange}` : '') +
    '}'
  );
}

/** The weight a CSS `font-weight` descriptor names: one, or the range
 *  of a variable face (`100 900`). */
function weightOf(value: string): FontFaceSource['weight'] | undefined {
  const one = (v: string): number | undefined => {
    if (v === '' || v === 'normal') return 400;
    if (v === 'bold') return 700;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };
  const [a = '', b, ...rest] = value.trim().split(/\s+/);
  if (rest.length) return undefined;
  const least = one(a);
  if (b === undefined || least === undefined) return least;
  const most = one(b);
  if (most === undefined) return undefined;
  return least === most
    ? least
    : [Math.min(least, most), Math.max(least, most)];
}

/** The descriptors of one `@font-face` rule, as a stylesheet gives them. */
export interface FaceDescriptors {
  family: string;
  weight: string;
  style: string;
  src: string;
  unicodeRange: string;
}

/**
 * The face one `@font-face` rule declares, with its URL made whole
 * against `base`, or undefined for a rule it cannot use. A variable
 * face's weight range and a split face's `unicode-range` are kept, so
 * the face embedded is the one the page draws with: without them a
 * variable face was passed over, and the files of a face split by script
 * all claimed every character, the last one declared drawing it.
 */
export function faceOfRule(
  rule: FaceDescriptors,
  base: string
): FontFaceSource | undefined {
  const weight = weightOf(rule.weight);
  if (weight === undefined) return undefined;
  const url = sourceUrl(rule.src);
  if (!url) return undefined;
  const range = rule.unicodeRange.trim();
  return {
    family: unquote(rule.family),
    weight,
    style: rule.style.trim() === 'italic' ? 'italic' : 'normal',
    src: new URL(url, base).href,
    ...(range ? { unicodeRange: range } : {}),
  };
}

/** The first URL in a `src` descriptor, preferring WOFF2, then WOFF,
 *  then any. */
function sourceUrl(src: string): string | undefined {
  const urls = [
    ...src.matchAll(
      /url\(\s*(['"]?)([^'")]+)\1\s*\)\s*(?:format\(\s*['"]?([\w-]+)['"]?\s*\))?/g
    ),
  ].map(m => ({ url: m[2] as string, format: m[3] ?? '' }));
  return (
    urls.find(u => u.format === 'woff2' || /\.woff2(?:$|[?#])/.test(u.url)) ??
    urls.find(u => u.format === 'woff' || /\.woff(?:$|[?#])/.test(u.url)) ??
    urls[0]
  )?.url;
}

/**
 * The faces the page declares with `@font-face` for the families and
 * faces `used` names (absent: every face), read from every stylesheet the
 * page can read (a stylesheet from another origin cannot be read and is
 * passed over).
 */
export function pageFaces(used?: UsedFaces): FontFaceSource[] {
  const out: FontFaceSource[] = [];
  const seen = new Set<string>();
  const visit = (rules: CSSRuleList, base: string) => {
    for (const rule of Array.from(rules)) {
      if ('cssRules' in rule && !(rule instanceof CSSFontFaceRule)) {
        try {
          visit((rule as CSSGroupingRule).cssRules, base);
        } catch {}
        continue;
      }
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const read = (name: string) => rule.style.getPropertyValue(name);
      const face = faceOfRule(
        {
          family: read('font-family'),
          weight: read('font-weight'),
          style: read('font-style'),
          src: read('src'),
          unicodeRange: read('unicode-range'),
        },
        base
      );
      if (!face) continue;
      if (
        used &&
        !(
          used.families.has(face.family) &&
          drawsUsed(face.weight, face.style ?? 'normal', used) &&
          coversAny(face.unicodeRange, used.chars)
        )
      )
        continue;
      const key = faceId(face);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(face);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    visit(rules, sheet.href ?? document.baseURI);
  }
  return out;
}

const fetched = new Map<string, Promise<Uint8Array>>();

/** A face's bytes, fetched once per URL for the page's life. */
export function faceBytes(src: FontFaceSource['src']): Promise<Uint8Array> {
  if (typeof src !== 'string')
    return Promise.resolve(
      src instanceof Uint8Array ? src : new Uint8Array(src)
    );
  let bytes = fetched.get(src);
  if (!bytes) {
    bytes = fetch(src).then(async r => {
      if (!r.ok) throw new Error(`could not load the font ${src}: ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    });
    fetched.set(src, bytes);
    bytes.catch(() => fetched.delete(src));
  }
  return bytes;
}

/** What tells two faces apart: one file declared twice for the same
 *  face (by a font set and by the page's own rules for it) is one. */
function faceId(f: FontFaceSource): string {
  let src = typeof f.src === 'string' ? f.src : `bytes:${f.src.byteLength}`;
  const base = (globalThis as { document?: { baseURI: string } }).document
    ?.baseURI;
  if (typeof f.src === 'string')
    try {
      src = new URL(f.src, base).href;
    } catch {}
  return `${f.family}|${String(f.weight ?? 400)}|${f.style ?? 'normal'}|${src}`;
}

/** The `<style>` text embedding `faces`, keeping only those `used`
 *  draws with: its families, in its weights and styles, for the
 *  characters it draws. */
export async function embeddedFaces(
  faces: readonly FontFaceSource[],
  used: UsedFaces
): Promise<string> {
  const seen = new Set<string>();
  const wanted = faces.filter(f => {
    if (
      !used.families.has(f.family) ||
      !(f.always || drawsUsed(f.weight, f.style ?? 'normal', used)) ||
      !coversAny(f.unicodeRange, used.chars)
    )
      return false;
    const id = typeof f.src === 'string' ? faceId(f) : undefined;
    if (id === undefined) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const rules = await Promise.all(
    wanted.map(async f =>
      faceRule(
        f.family,
        f.weight ?? 400,
        f.style ?? 'normal',
        await faceBytes(f.src),
        f.unicodeRange
      )
    )
  );
  return rules.join('');
}
