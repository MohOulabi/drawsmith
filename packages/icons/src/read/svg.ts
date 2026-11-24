import type { IconGlyph, IconPath } from '../types';
import {
  boxesMeet,
  IDENTITY,
  isIdentity,
  type Matrix,
  multiply,
  num,
  PATH_LIMITS,
  type PathBox,
  pathBox,
  scaleOf,
  transformPath,
} from './path';
import { readXml, type XmlElement } from './xml';

/*
 * An icon's SVG reduced to plain path data. Shapes become paths, transforms
 * are applied to the points, and paint is reduced to what a glyph can say:
 * filled or stroked, in the node's colour or (when colours are kept) a hex
 * colour. Anything that could run, fetch or show something else is refused
 * with a reason: scripts, event handlers, links and references outside the
 * file, embedded images and documents, text. Clips, masks, filters and
 * patterns are dropped, so a glyph that relies on them comes out simpler
 * than its source. Nothing of the source is passed on as it was written.
 */

/** How colours are read. `mono`: every painted shape takes the node's icon
 *  colour. `keep`: a shape painted in a definite colour keeps it as hex
 *  (`currentColor` still follows the node). */
export type GlyphColors = 'mono' | 'keep';

/** What reading a glyph gives: the glyph, or why it was refused. */
export type GlyphRead =
  | { ok: true; glyph: IconGlyph }
  | { ok: false; reason: string };

/** Most paths one glyph may have after merging neighbours of one paint. */
const MAX_PATHS = 64;

/** Longest path made by merging neighbours, well inside what the engine
 *  reads (`PATH_LIMITS`) in characters and in numbers. */
const MERGE_LIMIT = PATH_LIMITS.maxLength / 2;

/** Elements drawn as shapes. */
const SHAPES = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
]);

/** Elements whose content is never drawn and is skipped whole. */
const SKIPPED = new Set([
  'title',
  'desc',
  'metadata',
  'clipPath',
  'mask',
  'filter',
  'pattern',
  'marker',
  'symbol',
]);

/** Elements that are refused, with the reason given. */
const REFUSED: Readonly<Record<string, string>> = {
  script: 'it holds a script',
  foreignObject: 'it embeds another document',
  iframe: 'it embeds another document',
  image: 'it embeds an image',
  use: 'it refers to other content',
  a: 'it holds a link',
  text: 'it holds text, which cannot be drawn as path data',
  tspan: 'it holds text, which cannot be drawn as path data',
  textPath: 'it holds text, which cannot be drawn as path data',
  animate: 'it is animated',
  animateMotion: 'it is animated',
  animateTransform: 'it is animated',
  set: 'it is animated',
  switch: 'it chooses content by condition',
};

/** Colour names a source may use besides hex. */
const COLOR_NAMES: Readonly<Record<string, string>> = {
  white: '#ffffff',
  black: '#000000',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  gray: '#808080',
  grey: '#808080',
  orange: '#ffa500',
  yellow: '#ffff00',
};

interface Paint {
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillRule: string;
  hidden: boolean;
  fillOpacity: number;
  strokeOpacity: number;
  matrix: Matrix;
}

interface Ctx {
  mode: GlyphColors;
  /** Colours of gradients by id: their first stop's colour. */
  gradients: Map<string, string>;
  /** Fill and stroke set by class name in a `<style>`. */
  classes: Map<string, Record<string, string>>;
  paths: IconPath[];
  /** A box round everything the last path fills, when it is a fill. */
  filled?: PathBox | undefined;
}

/** A colour as `#rrggbb`, or undefined for anything else. */
function hexOf(value: string): string | undefined {
  const v = value.trim().toLowerCase();
  const named = COLOR_NAMES[v];
  if (named) return named;
  let m = /^#([0-9a-f]{3})([0-9a-f])?$/.exec(v);
  if (m) {
    const [r, g, b] = (m[1] as string).split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(v);
  if (m) return `#${m[1]}`;
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+\s*)?\)$/.exec(
    v
  );
  if (m) {
    const hex = [m[1], m[2], m[3]]
      .map(c => Math.min(255, Number(c)).toString(16).padStart(2, '0'))
      .join('');
    return `#${hex}`;
  }
  return undefined;
}

/** The numbers of a list such as `points` or a transform's arguments. */
function numbers(s: string): number[] | undefined {
  const parts = s
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  const out = parts.map(Number);
  return out.every(Number.isFinite) ? out : undefined;
}

/** A `transform` attribute as a matrix, or undefined when it is not one. */
function transformOf(value: string): Matrix | undefined {
  let m: Matrix = IDENTITY;
  const re =
    /\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)\s*,?/gy;
  let at = 0;
  for (;;) {
    re.lastIndex = at;
    const hit = re.exec(value);
    if (!hit) break;
    at = re.lastIndex;
    const a = numbers(hit[2] ?? '');
    if (!a) return undefined;
    let t: Matrix;
    switch (hit[1]) {
      case 'matrix':
        if (a.length !== 6) return undefined;
        t = a as Matrix;
        break;
      case 'translate':
        t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
        break;
      case 'scale':
        t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
        break;
      case 'rotate': {
        const r = ((a[0] ?? 0) * Math.PI) / 180;
        const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
        t = multiply(
          multiply(
            [1, 0, 0, 1, cx, cy],
            [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]
          ),
          [1, 0, 0, 1, -cx, -cy]
        );
        break;
      }
      case 'skewX':
        t = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      default:
        t = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    }
    m = multiply(m, t);
  }
  return value.slice(at).trim() === '' ? m : undefined;
}

/** `style="a: b; c: d"` as a map. */
function styleOf(value: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const part of value.split(';')) {
    const i = part.indexOf(':');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Reads `.name { fill: ...; stroke: ... }` rules from a stylesheet. Other
 *  rules are ignored; nothing of the stylesheet is passed on. */
function readClasses(css: string, into: Map<string, Record<string, string>>) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const rule of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const style = styleOf(rule[2] ?? '');
    for (const sel of (rule[1] ?? '').split(',')) {
      const m = /^\s*\.([-\w]+)\s*$/.exec(sel);
      if (m)
        into.set(m[1] as string, { ...into.get(m[1] as string), ...style });
    }
  }
}

/** Why `el` or anything under it must be refused, if anything. */
function refusal(el: XmlElement): string | undefined {
  const own = REFUSED[el.name];
  if (own) return own;
  for (const [name, value] of Object.entries(el.attrs)) {
    const lower = name.toLowerCase();
    if (lower.startsWith('on')) return 'it has an event handler';
    if (lower === 'href' || lower.endsWith(':href'))
      return 'it refers to other content';
    if (/javascript:|data:|vbscript:/i.test(value))
      return 'an attribute holds a script or embedded data';
    for (const u of value.matchAll(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi))
      if (!(u[2] ?? '').startsWith('#'))
        return 'it refers to something outside the file';
  }
  for (const c of el.children) {
    if (SKIPPED.has(c.name)) continue;
    const r = refusal(c);
    if (r) return r;
  }
  return undefined;
}

/** First colour of each gradient, and the classes of every stylesheet. */
function collect(el: XmlElement, ctx: Ctx): void {
  if (el.name === 'linearGradient' || el.name === 'radialGradient') {
    const id = el.attrs.id;
    const stop = el.children.find(c => c.name === 'stop');
    const color =
      stop &&
      hexOf(
        stop.attrs['stop-color'] ??
          styleOf(stop.attrs.style ?? '')['stop-color'] ??
          ''
      );
    if (id && color) ctx.gradients.set(id, color);
  }
  if (el.name === 'style') readClasses(el.text, ctx.classes);
  for (const c of el.children) collect(c, ctx);
}

/** `el`'s own presentation values: attributes, then classes, then its
 *  `style`, as CSS would rank them. */
function presentation(el: XmlElement, ctx: Ctx): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  for (const key of [
    'fill',
    'stroke',
    'stroke-width',
    'fill-rule',
    'display',
    'visibility',
    'opacity',
    'fill-opacity',
    'stroke-opacity',
  ])
    if (el.attrs[key] !== undefined) out[key] = el.attrs[key] as string;
  for (const cls of (el.attrs.class ?? '').split(/\s+/))
    Object.assign(out, ctx.classes.get(cls) ?? {});
  Object.assign(out, styleOf(el.attrs.style ?? ''));
  return out;
}

function inherit(el: XmlElement, parent: Paint, ctx: Ctx): Paint | undefined {
  const p = presentation(el, ctx);
  const own = el.attrs.transform;
  let matrix = parent.matrix;
  if (own !== undefined) {
    const t = transformOf(own);
    if (!t) return undefined;
    matrix = multiply(matrix, t);
  }
  const opacity = (key: string, base: number): number => {
    const v = p[key] === undefined ? 1 : Number.parseFloat(p[key] as string);
    return base * (Number.isFinite(v) ? v : 1);
  };
  const groupOpacity = opacity('opacity', 1);
  return {
    fill: p.fill ?? parent.fill,
    stroke: p.stroke ?? parent.stroke,
    strokeWidth:
      p['stroke-width'] !== undefined
        ? Number.parseFloat(p['stroke-width'] as string)
        : parent.strokeWidth,
    fillRule: p['fill-rule'] ?? parent.fillRule,
    hidden:
      parent.hidden ||
      p.display === 'none' ||
      p.visibility === 'hidden' ||
      groupOpacity === 0,
    fillOpacity: opacity('fill-opacity', parent.fillOpacity) * groupOpacity,
    strokeOpacity:
      opacity('stroke-opacity', parent.strokeOpacity) * groupOpacity,
    matrix,
  };
}

function attr(el: XmlElement, name: string): number {
  const v = Number.parseFloat(el.attrs[name] ?? '0');
  return Number.isFinite(v) ? v : Number.NaN;
}

/** A shape element as path data in its own coordinates. */
function shapePath(el: XmlElement): string | undefined {
  switch (el.name) {
    case 'path':
      return el.attrs.d;
    case 'rect': {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(k => attr(el, k));
      if (![x, y, w, h].every(Number.isFinite)) return undefined;
      const xx = x as number;
      const yy = y as number;
      const ww = w as number;
      const hh = h as number;
      if (ww <= 0 || hh <= 0) return '';
      let rx = el.attrs.rx !== undefined ? attr(el, 'rx') : Number.NaN;
      let ry = el.attrs.ry !== undefined ? attr(el, 'ry') : Number.NaN;
      if (!Number.isFinite(rx)) rx = Number.isFinite(ry) ? ry : 0;
      if (!Number.isFinite(ry)) ry = rx;
      rx = Math.min(Math.max(0, rx), ww / 2);
      ry = Math.min(Math.max(0, ry), hh / 2);
      if (rx === 0 || ry === 0)
        return `M${num(xx)} ${num(yy)}h${num(ww)}v${num(hh)}h${num(-ww)}Z`;
      const a = (dx: number, dy: number): string =>
        `a${num(rx)} ${num(ry)} 0 0 1 ${num(dx)} ${num(dy)}`;
      return (
        `M${num(xx + rx)} ${num(yy)}h${num(ww - 2 * rx)}${a(rx, ry)}` +
        `v${num(hh - 2 * ry)}${a(-rx, ry)}h${num(-(ww - 2 * rx))}` +
        `${a(-rx, -ry)}v${num(-(hh - 2 * ry))}${a(rx, -ry)}Z`
      );
    }
    case 'circle':
    case 'ellipse': {
      const cx = attr(el, 'cx');
      const cy = attr(el, 'cy');
      const rx = el.name === 'circle' ? attr(el, 'r') : attr(el, 'rx');
      const ry = el.name === 'circle' ? rx : attr(el, 'ry');
      if (![cx, cy, rx, ry].every(Number.isFinite)) return undefined;
      if (rx <= 0 || ry <= 0) return '';
      return (
        `M${num(cx - rx)} ${num(cy)}a${num(rx)} ${num(ry)} 0 1 0 ${num(2 * rx)} 0` +
        `a${num(rx)} ${num(ry)} 0 1 0 ${num(-2 * rx)} 0Z`
      );
    }
    case 'line': {
      const v = ['x1', 'y1', 'x2', 'y2'].map(k => attr(el, k));
      if (!v.every(Number.isFinite)) return undefined;
      return `M${num(v[0] as number)} ${num(v[1] as number)}L${num(v[2] as number)} ${num(v[3] as number)}`;
    }
    default: {
      const pts = numbers(el.attrs.points ?? '');
      if (!pts || pts.length < 4 || pts.length % 2) return undefined;
      const pairs: string[] = [];
      for (let i = 0; i < pts.length; i += 2)
        pairs.push(`${num(pts[i] as number)} ${num(pts[i + 1] as number)}`);
      return `M${pairs.join('L')}${el.name === 'polygon' ? 'Z' : ''}`;
    }
  }
}

/** A paint value as a glyph colour: undefined for the node's colour,
 *  `none` for no paint, else a hex colour. */
function colorOf(value: string, ctx: Ctx): string | undefined | 'none' {
  const v = value.trim();
  if (v === 'none' || v === 'transparent') return 'none';
  if (v.toLowerCase() === 'currentcolor' || ctx.mode === 'mono')
    return undefined;
  const ref = /^url\(\s*['"]?#([^)'"]+)['"]?\s*\)/.exec(v);
  if (ref) return ctx.gradients.get(ref[1] as string);
  return hexOf(v);
}

function emit(ctx: Ctx, path: IconPath): void {
  /* Neighbours with the same paint are drawn as one path, which keeps a
     glyph made of many small shapes under the path limit. Every piece
     starts with an absolute move (`transformPath` writes one), so a piece
     is drawn where it was however the piece before it ended.

     Strokes join freely: a line drawn twice in one colour looks the same.
     Fills join only where they cannot overlap. Filled as one path, two
     shapes that overlap would cut a hole in each other where they wind
     opposite ways, or anywhere at all under `evenodd`, and drawn apart
     they never do. */
  const last = ctx.paths[ctx.paths.length - 1];
  const box = path.paint === 'fill' ? pathBox(path.d) : undefined;
  if (
    last &&
    last.paint === path.paint &&
    last.color === path.color &&
    last.strokeWidth === path.strokeWidth &&
    last.fillRule === path.fillRule &&
    last.d.length + path.d.length <= MERGE_LIMIT &&
    (path.paint === 'stroke' ||
      (box !== undefined &&
        ctx.filled !== undefined &&
        !boxesMeet(ctx.filled, box)))
  ) {
    last.d += path.d;
    if (box && ctx.filled)
      ctx.filled = [
        Math.min(ctx.filled[0], box[0]),
        Math.min(ctx.filled[1], box[1]),
        Math.max(ctx.filled[2], box[2]),
        Math.max(ctx.filled[3], box[3]),
      ];
    return;
  }
  ctx.paths.push(path);
  ctx.filled = box;
}

/** Draws `el` and what is under it. Returns a reason when refused. */
function walk(el: XmlElement, paint: Paint, ctx: Ctx): string | undefined {
  if (SKIPPED.has(el.name) || el.name === 'defs' || el.name === 'style')
    return undefined;
  if (
    el.name === 'linearGradient' ||
    el.name === 'radialGradient' ||
    el.name === 'stop'
  )
    return undefined;
  const own = inherit(el, paint, ctx);
  if (!own) return 'it has a transform that cannot be read';
  if (el.name === 'g' || el.name === 'svg') {
    for (const c of el.children) {
      const r = walk(c, own, ctx);
      if (r) return r;
    }
    return undefined;
  }
  if (!SHAPES.has(el.name)) return `it holds a <${el.name}> element`;
  if (own.hidden) return undefined;
  const raw = shapePath(el);
  if (raw === undefined) return `a <${el.name}> cannot be read`;
  if (raw === '') return undefined;
  const d = transformPath(raw, own.matrix);
  if (d === undefined)
    return `a <${el.name}> has path data that cannot be read or is too long`;
  /* Lines and polylines have no area: unpainted fill does not matter. */
  const fill = el.name === 'line' ? 'none' : colorOf(own.fill, ctx);
  if (fill !== 'none' && own.fillOpacity > 0) {
    const p: IconPath = { d, paint: 'fill' };
    if (own.fillRule === 'evenodd') p.fillRule = 'evenodd';
    if (fill !== undefined) p.color = fill;
    emit(ctx, p);
  }
  const stroke = colorOf(own.stroke, ctx);
  const width = own.strokeWidth * scaleOf(own.matrix);
  if (stroke !== 'none' && own.strokeOpacity > 0 && width > 0) {
    const p: IconPath = {
      d,
      paint: 'stroke',
      strokeWidth: Number(num(width)),
    };
    if (stroke !== undefined) p.color = stroke;
    emit(ctx, p);
  }
  return undefined;
}

/** Options for `readGlyph`. */
export interface ReadGlyphOptions {
  mode: GlyphColors;
  /** The view box when the markup is an icon's body without its `<svg>`
   *  (Iconify), as left, top, width, height. */
  viewBox?: [number, number, number, number];
  /** How the root paints when nothing says otherwise. Absent: filled in
   *  black, as SVG's default; an Iconify body fills in the node's
   *  colour. */
  fill?: string;
}

/** Longest markup read for one icon, in characters. */
export const MAX_MARKUP = 1_048_576;

/**
 * Reads one icon's markup: a whole `<svg>` file, or (with `viewBox`) the
 * body of one. Never throws.
 */
export function readGlyph(
  markup: string,
  options: ReadGlyphOptions
): GlyphRead {
  if (typeof markup !== 'string')
    return { ok: false, reason: 'it is not text' };
  if (markup.length > MAX_MARKUP)
    return { ok: false, reason: 'it is too large for an icon' };
  const xml = readXml(markup);
  if (!xml.ok)
    return { ok: false, reason: `it is not well formed: ${xml.reason}` };
  let viewBox = options.viewBox;
  let roots = xml.roots;
  if (!viewBox) {
    const svg = roots.length === 1 ? roots[0] : undefined;
    if (svg?.name !== 'svg')
      return { ok: false, reason: 'it is not an <svg> file' };
    const vb = numbers(svg.attrs.viewBox ?? '');
    const w = Number.parseFloat(svg.attrs.width ?? '');
    const h = Number.parseFloat(svg.attrs.height ?? '');
    if (vb && vb.length === 4) viewBox = vb as [number, number, number, number];
    else if (w > 0 && h > 0) viewBox = [0, 0, w, h];
    else return { ok: false, reason: 'it has no view box or size' };
    roots = [svg];
  }
  if (!(viewBox[2] > 0 && viewBox[3] > 0))
    return { ok: false, reason: 'its view box is empty' };
  const ctx: Ctx = {
    mode: options.mode,
    gradients: new Map(),
    classes: new Map(),
    paths: [],
  };
  for (const r of roots) {
    const why = refusal(r);
    if (why) return { ok: false, reason: `refused: ${why}` };
    collect(r, ctx);
  }
  const root: Paint = {
    fill: options.fill ?? 'black',
    stroke: 'none',
    strokeWidth: 1,
    fillRule: 'nonzero',
    hidden: false,
    fillOpacity: 1,
    strokeOpacity: 1,
    matrix: IDENTITY,
  };
  for (const r of roots) {
    const why = walk(r, root, ctx);
    if (why) return { ok: false, reason: `refused: ${why}` };
  }
  if (ctx.paths.length === 0) return { ok: false, reason: 'it draws nothing' };
  if (ctx.paths.length > MAX_PATHS)
    return { ok: false, reason: 'it has too many differently painted parts' };
  return { ok: true, glyph: { viewBox, paths: ctx.paths } };
}

/** `glyph` with `m` applied to every path, its view box unchanged, or
 *  undefined when a path cannot be rewritten. */
export function applyMatrix(
  glyph: IconGlyph,
  m: Matrix
): IconGlyph | undefined {
  if (isIdentity(m)) return glyph;
  const paths: IconPath[] = [];
  for (const p of glyph.paths) {
    const d = transformPath(p.d, m);
    if (d === undefined) return undefined;
    const out: IconPath = { ...p, d };
    if (p.strokeWidth !== undefined)
      out.strokeWidth = Number(num(p.strokeWidth * scaleOf(m)));
    paths.push(out);
  }
  return { viewBox: glyph.viewBox, paths };
}
