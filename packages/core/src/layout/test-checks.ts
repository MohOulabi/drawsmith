/* Checks on laid-out geometry, for tests: what must hold for any document,
   whatever the layout. Each returns a list of problems, empty when all is
   well, so a failing test says what broke and where. */

import type { Geometry, Rect, Sizes } from '../geometry/types';
import { layoutOf } from '../model/layout-of';
import { radialShape } from '../model/tree-doc';
import type { DiagramDoc, Id, Point } from '../model/types';
import { distanceToOutline, flattenPath } from '../shapes/outline';
import { type ShapeRegistry, shapeRegistry } from '../shapes/registry';
import { FRAME_PADDING, frameInsets } from './graph';

/** Rounding to 0.01 can move a point by up to half of that. */
const SLACK = 0.02;

/** Whether two boxes share some area (touching edges do not count). */
export function overlaps(a: Rect, b: Rect, gap: number = SLACK): boolean {
  return (
    a.x < b.x + b.w - gap &&
    b.x < a.x + a.w - gap &&
    a.y < b.y + b.h - gap &&
    b.y < a.y + a.h - gap
  );
}

function inside(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - SLACK &&
    inner.y >= outer.y - SLACK &&
    inner.x + inner.w <= outer.x + outer.w + SLACK &&
    inner.y + inner.h <= outer.y + outer.h + SLACK
  );
}

function onBoundary(r: Rect, p: Point): boolean {
  const inX = p.x >= r.x - SLACK && p.x <= r.x + r.w + SLACK;
  const inY = p.y >= r.y - SLACK && p.y <= r.y + r.h + SLACK;
  const onV =
    Math.abs(p.x - r.x) <= SLACK || Math.abs(p.x - r.x - r.w) <= SLACK;
  const onH =
    Math.abs(p.y - r.y) <= SLACK || Math.abs(p.y - r.y - r.h) <= SLACK;
  return (onV && inY) || (onH && inX);
}

function bad(v: number): boolean {
  return !Number.isFinite(v);
}

/** Every problem in `g` laid out from `doc`. */
export function geometryProblems(
  doc: DiagramDoc,
  g: Geometry,
  shapes: ShapeRegistry = shapeRegistry(),
  sizes?: Sizes
): string[] {
  const out: string[] = [];
  const rects: [string, Rect][] = [
    ...g.nodes.map(n => [`node ${n.id}`, n] as [string, Rect]),
    ...g.groups.map(x => [`group ${x.id}`, x] as [string, Rect]),
    ['bounds', g.bounds],
  ];
  for (const e of g.edges)
    for (const k of ['label', 'fromLabel', 'toLabel'] as const) {
      const l = e[k];
      if (l) rects.push([`${k} of ${e.id}`, l]);
    }
  for (const [name, r] of rects) {
    if ([r.x, r.y, r.w, r.h].some(bad)) out.push(`${name} has a non-number`);
    if (r.w < 0 || r.h < 0) out.push(`${name} has a negative size`);
  }
  for (const e of g.edges) {
    if (e.points.length < 2) out.push(`edge ${e.id} has under two points`);
    if (e.points.some(p => bad(p.x) || bad(p.y)))
      out.push(`edge ${e.id} has a non-number`);
  }

  for (let i = 0; i < g.nodes.length; i++)
    for (let j = i + 1; j < g.nodes.length; j++) {
      const a = g.nodes[i] as Rect & { id: Id };
      const b = g.nodes[j] as Rect & { id: Id };
      if (overlaps(a, b)) out.push(`nodes ${a.id} and ${b.id} overlap`);
    }

  for (const e of g.edges)
    for (const k of ['label', 'fromLabel', 'toLabel'] as const) {
      const l = e[k];
      if (!l) continue;
      for (const n of g.nodes)
        if (overlaps(l, n)) out.push(`${k} of ${e.id} overlaps node ${n.id}`);
    }

  /* Labels keep clear of each other, of frame borders, and of the corners
     of a frame where its title is drawn. */
  const labels: [string, Rect][] = [];
  for (const e of g.edges)
    for (const k of ['label', 'fromLabel', 'toLabel'] as const) {
      const l = e[k];
      if (l) labels.push([`${k} of ${e.id}`, l]);
    }
  for (let i = 0; i < labels.length; i++)
    for (let j = i + 1; j < labels.length; j++) {
      const [na, a] = labels[i] as [string, Rect];
      const [nb, b] = labels[j] as [string, Rect];
      if (overlaps(a, b)) out.push(`${na} overlaps ${nb}`);
    }
  const titleSize = new Map((sizes?.groupTitles ?? []).map(s => [s.id, s]));
  for (const f of g.groups) {
    const title = titleSize.get(f.id);
    const corners: Rect[] = [];
    if (title) {
      const w = Math.min(f.w, title.w + 2 * FRAME_PADDING);
      const h = frameInsets(title)[0];
      corners.push(
        { x: f.x, y: f.y, w, h },
        { x: f.x + f.w - w, y: f.y, w, h }
      );
    }
    for (const [name, l] of labels) {
      if (overlaps(l, f) && !inside(f, l))
        out.push(`${name} lies across the border of ${f.id}`);
      if (corners.some(c => overlaps(l, c)))
        out.push(`${name} covers the title of ${f.id}`);
    }
  }

  const groupBox = new Map(g.groups.map(x => [x.id, x as Rect]));
  const parent = new Map<Id, Id>();
  for (const x of doc.groups ?? [])
    if (x.group !== undefined) parent.set(x.id, x.group);
  const frameAround = (start: Id | undefined): [Id, Rect] | undefined => {
    for (let at = start, n = 0; at !== undefined && n < 1_000; n++) {
      const box = groupBox.get(at);
      if (box) return [at, box];
      at = parent.get(at);
    }
    return undefined;
  };
  const nodeBox = new Map(g.nodes.map(n => [n.id, n as Rect]));
  for (const n of doc.nodes) {
    const box = nodeBox.get(n.id);
    const frame = frameAround(n.group);
    if (box && frame && !inside(frame[1], box))
      out.push(`node ${n.id} is outside group ${frame[0]}`);
  }
  for (const x of doc.groups ?? []) {
    const box = groupBox.get(x.id);
    const frame = frameAround(x.group);
    if (box && frame && !inside(frame[1], box))
      out.push(`group ${x.id} is outside group ${frame[0]}`);
  }

  const edgeById = new Map(doc.edges.map(e => [e.id, e]));
  // A mind map draws a topic that names no shape rounded, and a leaf as
  // its text on a line, which its branch meets at the line's near end.
  const radial = layoutOf(doc) === 'radial';
  const docNode = new Map(
    doc.nodes.map(n => [n.id, radial ? radialShape(n) : n])
  );
  const onLine = new Set(
    (sizes?.nodes ?? []).filter(s => s.underline).map(s => s.id)
  );
  /* A node's end must lie on its shape's outline, within half a unit; a
     group's on its frame's box. */
  const onEnd = (id: Id, p: Point): boolean => {
    const box = nodeBox.get(id);
    const node = docNode.get(id);
    if (box && onLine.has(id))
      return (
        Math.abs(p.y - (box.y + box.h)) <= 0.5 &&
        p.x >= box.x - 0.5 &&
        p.x <= box.x + box.w + 0.5
      );
    if (box && node) {
      const d = shapes.get(node.shape).outline(box.w, box.h, node);
      const polys = flattenPath(d).map(poly =>
        poly.map(q => ({ x: q.x + box.x, y: q.y + box.y }))
      );
      return distanceToOutline(polys, p) <= 0.5;
    }
    const frame = groupBox.get(id);
    return !frame || onBoundary(frame, p);
  };
  for (const path of g.edges) {
    const e = edgeById.get(path.id);
    if (!e) {
      out.push(`edge ${path.id} is not in the document`);
      continue;
    }
    const first = path.points[0] as Point;
    const last = path.points[path.points.length - 1] as Point;
    if (!onEnd(e.from, first))
      out.push(`edge ${e.id} does not start on the outline of ${e.from}`);
    if (!onEnd(e.to, last))
      out.push(`edge ${e.id} does not end on the outline of ${e.to}`);
  }
  return out;
}
