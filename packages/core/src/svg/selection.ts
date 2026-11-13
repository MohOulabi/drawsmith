/*
 * `@drawsmith/core/svg/selection`: the picture of part of a diagram, the
 * scene of the elements named, with a view box round them and a margin, so
 * `renderSvg` of it draws only them. Works on the scene's records alone,
 * after the scene is built. An entry of its own, so a page that draws
 * whole diagrams never loads it.
 */
import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import type { Scene, SceneElement, SceneItem, ScenePath } from './scene/types';

/** Options for `selectionScene`. */
export interface SelectionSceneOptions {
  /** Room round what is drawn, in diagram units. Absent: 24, the default
   *  theme's canvas padding, so a selection of everything is framed as
   *  the whole diagram is. */
  margin?: number;
  /**
   * Where everything was laid out, as the scene was built from it. With
   * it, the box round the selection takes in each node's and frame's own
   * box and each edge label's, which hold their text exactly; without it,
   * text is measured roughly from its length.
   */
  geometry?: Geometry;
}

/** An affine transform, as SVG's matrix(a b c d e f). */
type Matrix = readonly [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Reads an SVG transform list: translate, scale, rotate and matrix. */
function readTransform(text: string): Matrix {
  let m = IDENTITY;
  for (const [, name, args] of text.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = (args ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const [a = 0, b, c, d = 0, e = 0, f = 0] = v;
    let n: Matrix = IDENTITY;
    if (name === 'translate') n = [1, 0, 0, 1, a, b ?? 0];
    else if (name === 'scale') n = [a, 0, 0, b ?? a, 0, 0];
    else if (name === 'matrix') n = [a, b ?? 0, c ?? 0, d, e, f];
    else if (name === 'rotate') {
      const r = (a * Math.PI) / 180;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      n = [cos, sin, -sin, cos, 0, 0];
      if (b !== undefined)
        n = multiply(multiply([1, 0, 0, 1, b, c ?? 0], n), [
          1,
          0,
          0,
          1,
          -b,
          -(c ?? 0),
        ]);
    }
    m = multiply(m, n);
  }
  return m;
}

/** A box being grown, empty to begin with. */
interface Extent {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function emptyExtent(): Extent {
  return { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
}

function addPoint(e: Extent, x: number, y: number): void {
  if (!(Number.isFinite(x) && Number.isFinite(y))) return;
  if (x < e.x0) e.x0 = x;
  if (y < e.y0) e.y0 = y;
  if (x > e.x1) e.x1 = x;
  if (y > e.y1) e.y1 = y;
}

/** Adds `local` to `e` through the transform, by its corners. */
function addExtent(e: Extent, local: Extent, m: Matrix): void {
  if (local.x0 > local.x1) return;
  for (const x of [local.x0, local.x1])
    for (const y of [local.y0, local.y1])
      addPoint(e, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
}

/** Where a cubic or quadratic Bézier coordinate turns, as parameters
 *  strictly between 0 and 1. */
function turns(p: readonly number[]): number[] {
  const out: number[] = [];
  const keep = (t: number) => {
    if (t > 0 && t < 1) out.push(t);
  };
  if (p.length === 3) {
    const den = (p[0] as number) - 2 * (p[1] as number) + (p[2] as number);
    if (den !== 0) keep(((p[0] as number) - (p[1] as number)) / den);
    return out;
  }
  const [p0, p1, p2, p3] = p as [number, number, number, number];
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  if (Math.abs(a) < 1e-12) {
    if (b !== 0) keep(-c / b);
    return out;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return out;
  const s = Math.sqrt(disc);
  keep((-b + s) / (2 * a));
  keep((-b - s) / (2 * a));
  return out;
}

function bezier(p: readonly number[], t: number): number {
  const u = 1 - t;
  if (p.length === 3)
    return (
      u * u * (p[0] as number) +
      2 * u * t * (p[1] as number) +
      t * t * (p[2] as number)
    );
  return (
    u * u * u * (p[0] as number) +
    3 * u * u * t * (p[1] as number) +
    3 * u * t * t * (p[2] as number) +
    t * t * t * (p[3] as number)
  );
}

function addCurve(e: Extent, xs: number[], ys: number[]): void {
  addPoint(e, xs[0] as number, ys[0] as number);
  addPoint(e, xs.at(-1) as number, ys.at(-1) as number);
  for (const t of [...turns(xs), ...turns(ys)])
    addPoint(e, bezier(xs, t), bezier(ys, t));
}

/** An elliptical arc's extent, by its centre form (SVG 1.1, F.6.5). */
function addArc(
  e: Extent,
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number
): void {
  addPoint(e, x1, y1);
  addPoint(e, x2, y2);
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return;
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy;
  const yp = -sin * dx + cos * dy;
  const grow = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (grow > 1) {
    rx *= Math.sqrt(grow);
    ry *= Math.sqrt(grow);
  }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  const k =
    (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (den || 1)));
  const cxp = (k * rx * yp) / ry;
  const cyp = (-k * ry * xp) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const at = (ux: number, uy: number) => Math.atan2(uy, ux);
  const t1 = at((xp - cxp) / rx, (yp - cyp) / ry);
  let dt = at((-xp - cxp) / rx, (-yp - cyp) / ry) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  /* The arc's furthest points on each axis lie where the derivative of x
     or y is zero; every quarter turn from those angles is checked. */
  const tx = Math.atan2(-ry * sin, rx * cos);
  const ty = Math.atan2(ry * cos, rx * sin);
  for (const base of [tx, ty])
    for (let k2 = -4; k2 <= 4; k2++) {
      const t = base + (k2 * Math.PI) / 2;
      const rel = dt >= 0 ? t - t1 : t1 - t;
      const span = Math.abs(dt);
      const r = ((rel % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      if (r <= span)
        addPoint(
          e,
          cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
          cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos
        );
    }
}

const PATH_TOKEN =
  /[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

/** The extent of a path's geometry, without its stroke. */
function pathExtent(d: string): Extent {
  const e = emptyExtent();
  const tokens = d.match(PATH_TOKEN) ?? [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  /* The last control point, for S and T. */
  let cx = 0;
  let cy = 0;
  let prev = '';
  const num = (): number => Number(tokens[i++]);
  const more = (): boolean =>
    i < tokens.length && !/^[A-Za-z]$/.test(tokens[i] as string);
  while (i < tokens.length) {
    const t = tokens[i] as string;
    if (/^[A-Za-z]$/.test(t)) {
      cmd = t;
      i++;
    } else if (cmd === '') {
      i++;
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    const c = cmd.toUpperCase();
    if (c === 'Z') {
      x = sx;
      y = sy;
      prev = c;
      continue;
    }
    if (!more()) continue;
    if (c === 'M') {
      x = ox + num();
      y = oy + num();
      sx = x;
      sy = y;
      addPoint(e, x, y);
      cmd = rel ? 'l' : 'L';
    } else if (c === 'L') {
      x = ox + num();
      y = oy + num();
      addPoint(e, x, y);
    } else if (c === 'H') {
      x = ox + num();
      addPoint(e, x, y);
    } else if (c === 'V') {
      y = oy + num();
      addPoint(e, x, y);
    } else if (c === 'C' || c === 'S') {
      let x1: number;
      let y1: number;
      if (c === 'C') {
        x1 = ox + num();
        y1 = oy + num();
      } else {
        x1 = prev === 'C' || prev === 'S' ? 2 * x - cx : x;
        y1 = prev === 'C' || prev === 'S' ? 2 * y - cy : y;
      }
      const x2 = ox + num();
      const y2 = oy + num();
      const x3 = ox + num();
      const y3 = oy + num();
      addCurve(e, [x, x1, x2, x3], [y, y1, y2, y3]);
      cx = x2;
      cy = y2;
      x = x3;
      y = y3;
    } else if (c === 'Q' || c === 'T') {
      let x1: number;
      let y1: number;
      if (c === 'Q') {
        x1 = ox + num();
        y1 = oy + num();
      } else {
        x1 = prev === 'Q' || prev === 'T' ? 2 * x - cx : x;
        y1 = prev === 'Q' || prev === 'T' ? 2 * y - cy : y;
      }
      const x2 = ox + num();
      const y2 = oy + num();
      addCurve(e, [x, x1, x2], [y, y1, y2]);
      cx = x1;
      cy = y1;
      x = x2;
      y = y2;
    } else if (c === 'A') {
      const rx = num();
      const ry = num();
      const angle = num();
      const large = num() !== 0;
      const sweep = num() !== 0;
      const x2 = ox + num();
      const y2 = oy + num();
      addArc(e, x, y, rx, ry, angle, large, sweep, x2, y2);
      x = x2;
      y = y2;
    } else i++;
    prev = c;
  }
  return e;
}

/** A rough box for a line of text: an average advance of 0.62 of the
 *  size a character, from the ascender to the descender. */
function textExtent(el: Extract<SceneElement, { type: 'text' }>): Extent {
  const e = emptyExtent();
  const w = 0.62 * el.fontSize * [...el.text].length;
  let anchor = el.textAnchor;
  if (el.direction === 'rtl')
    anchor = anchor === 'start' ? 'end' : anchor === 'end' ? 'start' : anchor;
  const left =
    anchor === 'start' ? el.x : anchor === 'end' ? el.x - w : el.x - w / 2;
  addPoint(e, left, el.y - 0.95 * el.fontSize);
  addPoint(e, left + w, el.y + 0.3 * el.fontSize);
  return e;
}

function elementExtent(
  e: Extent,
  el: SceneElement,
  m: Matrix,
  withText: boolean
): void {
  if (el.type === 'g') {
    const inner = el.transform ? multiply(m, readTransform(el.transform)) : m;
    for (const c of el.children) elementExtent(e, c, inner, withText);
  } else if (el.type === 'path') addExtent(e, pathExtent(el.d), m);
  else if (el.type === 'line') {
    const l = emptyExtent();
    addPoint(l, el.x1, el.y1);
    addPoint(l, el.x2, el.y2);
    addExtent(e, l, m);
  } else if (withText) addExtent(e, textExtent(el), m);
}

function addRect(e: Extent, r: Rect | undefined): void {
  if (!r) return;
  addPoint(e, r.x, r.y);
  addPoint(e, r.x + r.w, r.y + r.h);
}

/** The ids drawn when `ids` are selected: every member of a selected
 *  group at any depth, and every edge selected or with both ends drawn. */
function drawnIds(doc: DiagramDoc, ids: Iterable<Id>): Set<Id> {
  const chosen = new Set(ids);
  const groups = new Set<Id>();
  for (const g of doc.groups ?? []) if (chosen.has(g.id)) groups.add(g.id);
  /* Groups inside a chosen group, however deep, until nothing changes. */
  let grew = groups.size > 0;
  while (grew) {
    grew = false;
    for (const g of doc.groups ?? [])
      if (!groups.has(g.id) && g.group !== undefined && groups.has(g.group)) {
        groups.add(g.id);
        grew = true;
      }
  }
  const out = new Set<Id>(groups);
  for (const n of doc.nodes)
    if (chosen.has(n.id) || (n.group !== undefined && groups.has(n.group)))
      out.add(n.id);
  for (const e of doc.edges)
    if (chosen.has(e.id) || (out.has(e.from) && out.has(e.to))) out.add(e.id);
  return out;
}

/**
 * The scene of the elements `ids` names, with a view box round them and a
 * margin, so `renderSvg` of it is the picture of the selection, drawn
 * exactly as in the whole diagram. A selected group (a frame) brings
 * everything inside it. An edge is drawn when both its ends are, or when
 * it is selected itself: a selected edge whose ends are not selected is
 * drawn alone, its line, arrowheads and labels, without the nodes at its
 * ends. The background is kept, cut to the new view box. Null when
 * nothing selected is drawn in the scene.
 *
 * `scene` must be the scene of `doc` (as `buildScene` or an editing
 * session gives it). Ids that are not in the document are ignored.
 */
export function selectionScene(
  scene: Scene,
  doc: DiagramDoc,
  ids: Iterable<Id>,
  options: SelectionSceneOptions = {}
): Scene | null {
  const wanted = drawnIds(doc, ids);
  const items = scene.items.filter(i => i.id !== undefined && wanted.has(i.id));
  if (items.length === 0) return null;
  const geometry = options.geometry;
  const e = emptyExtent();
  for (const item of items)
    for (const el of item.elements)
      elementExtent(e, el, IDENTITY, geometry === undefined);
  if (geometry) {
    for (const n of geometry.nodes) if (wanted.has(n.id)) addRect(e, n);
    for (const g of geometry.groups) if (wanted.has(g.id)) addRect(e, g);
    for (const p of geometry.edges)
      if (wanted.has(p.id)) {
        addRect(e, p.label);
        addRect(e, p.fromLabel);
        addRect(e, p.toLabel);
      }
  }
  if (!(e.x0 <= e.x1 && e.y0 <= e.y1)) return null;
  const margin = Math.max(0, options.margin ?? 24);
  const x = Math.floor(e.x0 - margin);
  const y = Math.floor(e.y0 - margin);
  const viewBox: Rect = {
    x,
    y,
    w: Math.ceil(e.x1 + margin) - x,
    h: Math.ceil(e.y1 + margin) - y,
  };
  const out: SceneItem[] = [];
  const background = scene.items.find(i => i.part === 'background');
  const fill = (background?.elements[0] as ScenePath | undefined)?.fill;
  if (background && fill !== undefined)
    out.push({
      kind: 'background',
      part: 'background',
      elements: [
        {
          type: 'path',
          d: `M${x} ${y}H${x + viewBox.w}V${y + viewBox.h}H${x}Z`,
          fill,
          stroke: 'none',
        },
      ],
    });
  out.push(...items);
  const nodes = new Set(items.filter(i => i.part === 'node').map(i => i.id))
    .size;
  const edges = new Set(items.filter(i => i.part === 'edge').map(i => i.id))
    .size;
  return {
    viewBox,
    title: scene.title,
    description: `${nodes} ${nodes === 1 ? 'node' : 'nodes'} and ${edges} ${edges === 1 ? 'connection' : 'connections'}`,
    items: out,
  };
}
