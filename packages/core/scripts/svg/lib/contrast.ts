// Contrast inside a drawing, measured from the scene: every line of text
// against what is painted behind it, and every line and outline against
// its ground, in one colour mode.
//
// Colours are resolved as the export flattener resolves them: theme
// variables from the theme's own values for the mode, `color-mix(in
// oklab, ...)` worked out with the same Oklab mix, and `color-mix(in
// srgb, ...)` (a label's backing over a translucent backdrop) mixed
// channel by channel, as a browser composites. What is behind a point is
// every filled shape painted before the element that holds the point, laid
// one over another in paint order, so a part-transparent fill shows what is
// under it.
import { isShadowCopies } from '../../../src/svg/scene/copies.ts';
import type { Scene, SceneElement } from '../../../src/svg/scene/types.ts';
import { DEFAULT_FACES } from '../../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../../src/text/measure.ts';
import { contrast, mixOklab, over } from '../../../src/theme/color.ts';
import { themeVariables } from '../../../src/theme/css.ts';
import type { ColorMode, Theme } from '../../../src/theme/theme.ts';

const measurer = createTableMeasurer(DEFAULT_FACES);

/** WCAG 2's bars: text, large text (24 px, or 18.66 px bold) and marks. */
export const TEXT_BAR = 4.5;
export const LARGE_TEXT_BAR = 3;
export const LINE_BAR = 3;

/** One piece of a drawing measured against what is behind it. */
export interface Reading {
  /** `kind:id:part` of the scene item, as the scene tags it. */
  item: string;
  /** `text` or `line`. */
  what: 'text' | 'line';
  /** The text, or the element drawn (`path`, `line`). */
  detail: string;
  /** The colours as plain hex. */
  fg: string;
  bg: string;
  /** The colour values as the scene writes them: the text or line, and
   *  the topmost fill behind it (absent: the diagram's background). */
  fgValue: string;
  bgValue?: string;
  ratio: number;
  bar: number;
}

/** A function from a scene colour value to a hex colour, or undefined for
 *  `none` and anything it cannot read. */
export type Resolve = (value: string) => string | undefined;

/** Colour resolution for one theme in one mode. */
export function resolver(theme: Theme, mode: ColorMode): Resolve {
  const vars = new Map(themeVariables(theme, mode));
  const resolve = (value: string): string | undefined => {
    const v = value.trim();
    if (v === 'none' || v === 'transparent') return undefined;
    if (v.startsWith('#')) return v;
    const ref = /^var\((--[\w-]+)(?:,\s*([\s\S]+))?\)$/.exec(v);
    if (ref) {
      const found = vars.get(ref[1] as string);
      if (found !== undefined) return resolve(found);
      return ref[2] === undefined ? undefined : resolve(ref[2]);
    }
    const mix = /^color-mix\(in (oklab|srgb),\s*([\s\S]+)\)$/.exec(v);
    if (mix) {
      const parts = splitTop(mix[2] as string);
      if (parts.length !== 2) return undefined;
      const [a, b] = parts.map(p => {
        const m = /^([\s\S]+?)\s+([\d.]+)%$/.exec(p.trim());
        return m
          ? { color: m[1] as string, pct: Number(m[2]) / 100 }
          : { color: p.trim(), pct: undefined };
      }) as [{ color: string; pct?: number }, { color: string; pct?: number }];
      const ca = resolve(a.color);
      const cb = resolve(b.color);
      if (!ca || !cb) return undefined;
      const share =
        a.pct ?? (b.pct === undefined ? 0.5 : 1 - (b.pct as number));
      return mix[1] === 'srgb'
        ? mixSrgb(ca, cb, share)
        : mixOklab(ca, cb, share);
    }
    return undefined;
  };
  return resolve;
}

/** `amount` of `a` mixed into `b`, channel by channel in sRGB, as an
 *  opaque hex colour: what `color-mix(in srgb, ...)` gives for opaque
 *  colours, and what painting `a` at that alpha over `b` gives. */
function mixSrgb(a: string, b: string, amount: number): string {
  const channel = (hex: string, i: number): number => {
    const h = hex.slice(1);
    const long =
      h.length <= 4
        ? h
            .slice(0, 3)
            .split('')
            .map(c => c + c)
            .join('')
        : h.slice(0, 6);
    return Number.parseInt(long.slice(2 * i, 2 * i + 2), 16);
  };
  let out = '#';
  for (let i = 0; i < 3; i++) {
    const v = Math.round(channel(a, i) * amount + channel(b, i) * (1 - amount));
    out += v.toString(16).padStart(2, '0');
  }
  return out;
}

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

type Pt = [number, number];

/** Path data as polylines, one per subpath, with arcs and curves sampled. */
export function polylines(d: string): Pt[][] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;
  const num = (): number => Number(tokens[i++]);
  const push = (p: Pt): void => {
    cur.push(p);
    x = p[0];
    y = p[1];
  };
  while (i < tokens.length) {
    const t = tokens[i] as string;
    if (/[a-zA-Z]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        cur.push([sx, sy]);
        x = sx;
        y = sy;
        continue;
      }
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': {
        if (cur.length) out.push(cur);
        cur = [];
        const p: Pt = [ox + num(), oy + num()];
        push(p);
        sx = p[0];
        sy = p[1];
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L':
        push([ox + num(), oy + num()]);
        break;
      case 'H':
        push([(rel ? x : 0) + num(), y]);
        break;
      case 'V':
        push([x, (rel ? y : 0) + num()]);
        break;
      case 'C': {
        const p1: Pt = [ox + num(), oy + num()];
        const p2: Pt = [ox + num(), oy + num()];
        const p3: Pt = [ox + num(), oy + num()];
        const p0: Pt = [x, y];
        for (let k = 1; k <= 8; k++) {
          const s = k / 8;
          const u = 1 - s;
          push([
            u * u * u * p0[0] +
              3 * u * u * s * p1[0] +
              3 * u * s * s * p2[0] +
              s * s * s * p3[0],
            u * u * u * p0[1] +
              3 * u * u * s * p1[1] +
              3 * u * s * s * p2[1] +
              s * s * s * p3[1],
          ]);
        }
        break;
      }
      case 'Q': {
        const p1: Pt = [ox + num(), oy + num()];
        const p2: Pt = [ox + num(), oy + num()];
        const p0: Pt = [x, y];
        for (let k = 1; k <= 8; k++) {
          const s = k / 8;
          const u = 1 - s;
          push([
            u * u * p0[0] + 2 * u * s * p1[0] + s * s * p2[0],
            u * u * p0[1] + 2 * u * s * p1[1] + s * s * p2[1],
          ]);
        }
        break;
      }
      case 'A': {
        const rx = num();
        const ry = num();
        const rot = num();
        const large = num();
        const sweep = num();
        const to: Pt = [ox + num(), oy + num()];
        for (const p of arcPoints([x, y], to, rx, ry, rot, large, sweep))
          push(p);
        break;
      }
      default:
        i++;
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Points along an SVG arc, from its endpoint form (SVG 1.1, F.6.5). */
function arcPoints(
  from: Pt,
  to: Pt,
  rx0: number,
  ry0: number,
  rotDeg: number,
  large: number,
  sweep: number
): Pt[] {
  let rx = Math.abs(rx0);
  let ry = Math.abs(ry0);
  if (rx === 0 || ry === 0) return [to];
  const phi = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (from[0] - to[0]) / 2;
  const dy = (from[1] - to[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2;
  const cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number): number => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = angle(
    (x1 - cx1) / rx,
    (y1 - cy1) / ry,
    (-x1 - cx1) / rx,
    (-y1 - cy1) / ry
  );
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const out: Pt[] = [];
  const steps = 12;
  for (let s = 1; s <= steps; s++) {
    const t = t1 + (dt * s) / steps;
    out.push([
      cos * rx * Math.cos(t) - sin * ry * Math.sin(t) + cx,
      sin * rx * Math.cos(t) + cos * ry * Math.sin(t) + cy,
    ]);
  }
  out[out.length - 1] = to;
  return out;
}

function inside(poly: Pt[], p: Pt): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as Pt;
    const [xj, yj] = poly[j] as Pt;
    if (
      yi > p[1] !== yj > p[1] &&
      p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    )
      hit = !hit;
  }
  return hit;
}

/** One element of the scene with its place in paint order. */
interface Painted {
  el: SceneElement;
  /** Offset of the groups it sits in. */
  dx: number;
  dy: number;
  item: string;
  /** Filled area, as polygons in canvas units; empty for no fill. */
  area: Pt[][];
  fill?: string;
  fillValue?: string;
}

function flatten(scene: Scene, resolve: Resolve): Painted[] {
  const out: Painted[] = [];
  const walk = (
    els: SceneElement[],
    dx: number,
    dy: number,
    item: string,
    icon: boolean
  ): void => {
    for (const el of els) {
      /* A shadow's copies are neither a mark nor a ground: faint and
         under the outline, they are left out, as a filter's shadow was. */
      if (isShadowCopies(el)) continue;
      if (el.type === 'g') {
        const m = /translate\(\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*\)/.exec(
          el.transform ?? ''
        );
        walk(
          el.children,
          dx + (m ? Number(m[1]) : 0),
          dy + (m ? Number(m[2]) : 0),
          item,
          icon || el.className === 'drawsmith-icon'
        );
        continue;
      }
      const p: Painted = { el, dx, dy, item, area: [] };
      /* Icon glyphs and edges (their lines and heads) are marks, not
         grounds: nothing is set on them, and an arrowhead's tip touching
         an outline is not what the outline is seen against. */
      if (el.type === 'path' && !icon && !item.endsWith(':edge')) {
        const fill = resolve(el.fill);
        if (fill) {
          p.fill = fill;
          p.fillValue = el.fill;
          p.area = polylines(el.d).map(l =>
            l.map(([x, y]) => [x + dx, y + dy] as Pt)
          );
        }
      }
      out.push(p);
    }
  };
  for (const it of scene.items)
    walk(it.elements, 0, 0, `${it.kind}:${it.id ?? ''}:${it.part}`, false);
  return out;
}

/** What is painted at `p` beneath element `upTo`, as an opaque colour. */
function groundAt(
  painted: Painted[],
  upTo: number,
  p: Pt,
  base: string
): { bg: string; value?: string } {
  let bg = base;
  let value: string | undefined;
  for (let i = 0; i < upTo; i++) {
    const e = painted[i] as Painted;
    if (!e.fill || !e.area.some(a => a.length > 2 && inside(a, p))) continue;
    bg = over(e.fill, bg);
    if (!e.item.endsWith(':background')) value = e.fillValue;
  }
  return value === undefined ? { bg } : { bg, value };
}

/** Points along a stroked element to read its ground at. */
function linePoints(e: Painted): Pt[] {
  const el = e.el;
  if (el.type === 'line') {
    const pts: Pt[] = [];
    for (const s of [0.25, 0.5, 0.75])
      pts.push([
        el.x1 + (el.x2 - el.x1) * s + e.dx,
        el.y1 + (el.y2 - el.y1) * s + e.dy,
      ]);
    return pts;
  }
  if (el.type !== 'path') return [];
  const pts: Pt[] = [];
  for (const line of polylines(el.d))
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1] as Pt;
      const [x1, y1] = line[i] as Pt;
      if (Math.hypot(x1 - x0, y1 - y0) < 4) continue;
      pts.push([(x0 + x1) / 2 + e.dx, (y0 + y1) / 2 + e.dy]);
    }
  return pts;
}

/** The text's left and right ends, from its measured width. */
function textSpan(el: SceneElement & { type: 'text' }): [number, number] {
  const w = measurer.measure(el.text, {
    size: el.fontSize,
    weight: el.fontWeight,
    italic: el.fontStyle === 'italic',
  });
  const rtl = el.direction === 'rtl';
  const a = el.textAnchor;
  if (a === 'middle') return [el.x - w / 2, el.x + w / 2];
  const startsLeft = (a === 'start') !== rtl;
  return startsLeft ? [el.x, el.x + w] : [el.x - w, el.x];
}

/** Reads every text and every line of a scene in one mode. */
export function readScene(
  scene: Scene,
  theme: Theme,
  mode: ColorMode
): Reading[] {
  const resolve = resolver(theme, mode);
  const base = theme[mode].background;
  const painted = flatten(scene, resolve);
  const out: Reading[] = [];
  painted.forEach((e, i) => {
    const el = e.el;
    if (el.type === 'text') {
      const fg = resolve(el.fill);
      if (!fg || el.text.trim() === '') return;
      const [l, r] = textSpan(el);
      const y = el.y + e.dy - el.fontSize * 0.35;
      const xs = [l + 1, (l + r) / 2, r - 1].map(x => x + e.dx);
      let worst: { bg: string; value?: string; ratio: number } | undefined;
      for (const x of xs) {
        const g = groundAt(painted, i, [x, y], base);
        const ratio = contrast(over(fg, g.bg), g.bg);
        if (!worst || ratio < worst.ratio) worst = { ...g, ratio };
      }
      if (!worst) return;
      const large =
        el.fontSize >= 24 ||
        (el.fontSize >= 18.66 && (el.fontWeight ?? 400) >= 700);
      out.push({
        item: e.item,
        what: 'text',
        detail: el.text,
        fg: over(fg, worst.bg),
        bg: worst.bg,
        fgValue: el.fill,
        ...(worst.value !== undefined && { bgValue: worst.value }),
        ratio: worst.ratio,
        bar: large ? LARGE_TEXT_BAR : TEXT_BAR,
      });
      return;
    }
    if (el.type !== 'path' && el.type !== 'line') return;
    if (e.item.endsWith(':background')) return;
    const fg = resolve(el.stroke);
    if (!fg) return;
    if ((el.strokeWidth ?? 1) <= 0) return;
    let worst: { bg: string; value?: string; ratio: number } | undefined;
    for (const p of linePoints(e)) {
      const g = groundAt(painted, i, p, base);
      const ratio = contrast(over(fg, g.bg), g.bg);
      if (!worst || ratio < worst.ratio) worst = { ...g, ratio };
    }
    if (!worst) return;
    out.push({
      item: e.item,
      what: 'line',
      detail: el.type,
      fg: over(fg, worst.bg),
      bg: worst.bg,
      fgValue: el.stroke,
      ...(worst.value !== undefined && { bgValue: worst.value }),
      ratio: worst.ratio,
      bar: LINE_BAR,
    });
  });
  return out;
}
