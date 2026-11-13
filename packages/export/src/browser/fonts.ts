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
  /** The face's weight, as CSS writes it. Absent: 400. */
  weight?: number;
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
 *  styles it draws in. */
export interface UsedFaces {
  families: Set<string>;
  /** `400`, `600 italic`, ... */
  faces: Set<string>;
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
  return { families, faces };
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
  weight: number,
  style: 'normal' | 'italic',
  bytes: Uint8Array,
  unicodeRange?: string
): string {
  const format = fontFormat(bytes);
  const mime =
    format === 'opentype' ? 'otf' : format === 'truetype' ? 'ttf' : format;
  return (
    `@font-face{font-family:${quoteCss(family)};` +
    `src:url(data:font/${mime};base64,${base64(bytes)}) format('${format}');` +
    `font-weight:${weight};font-style:${style}` +
    (unicodeRange ? `;unicode-range:${unicodeRange}` : '') +
    '}'
  );
}

/** The weight a CSS `font-weight` names, for a single weight. */
function weightOf(value: string): number | undefined {
  const v = value.trim();
  if (v === '' || v === 'normal') return 400;
  if (v === 'bold') return 700;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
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
      const family = unquote(rule.style.getPropertyValue('font-family'));
      if (used && !used.families.has(family)) continue;
      const weight = weightOf(rule.style.getPropertyValue('font-weight'));
      const style =
        rule.style.getPropertyValue('font-style').trim() === 'italic'
          ? 'italic'
          : 'normal';
      if (
        weight === undefined ||
        (used && !used.faces.has(faceKey(weight, style)))
      )
        continue;
      const url = sourceUrl(rule.style.getPropertyValue('src'));
      if (!url) continue;
      const src = new URL(url, base).href;
      const key = `${family}|${weight}|${style}|${src}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ family, weight, style, src });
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

/** The `<style>` text embedding `faces`, keeping only those `used`
 *  draws with. */
export async function embeddedFaces(
  faces: readonly FontFaceSource[],
  used: UsedFaces
): Promise<string> {
  const wanted = faces.filter(
    f =>
      used.families.has(f.family) &&
      (f.always ||
        used.faces.has(faceKey(f.weight ?? 400, f.style ?? 'normal')))
  );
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
