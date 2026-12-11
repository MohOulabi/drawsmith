/**
 * A tiny stand-in for layout, for tests and the gallery only: nodes the
 * document places keep their place, the others go on a grid in document
 * order; frames wrap their members; edges run as simple elbows between the
 * facing sides of their ends, with the label on the middle segment. A node
 * that turns keeps its angle on its box, and its edges run to its bounds.
 * A node that is mirrored keeps its flips on its box.
 * It is not a layout engine and never ships.
 */

import { rotatedBounds } from '../geometry/angle';
import { flipFields } from '../geometry/flip';
import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  Sizes,
} from '../geometry/types';
import { angleOf, flipOf } from '../model/angle';
import type { DiagramDoc, Id, Point } from '../model/types';

export interface GridOptions {
  /** Nodes per row. Absent: about the square root of the node count. */
  columns?: number;
  /** Gap between cells. Absent: 70 across, 80 down. */
  gapX?: number;
  gapY?: number;
}

function union(rects: Rect[]): Rect | undefined {
  if (!rects.length) return undefined;
  const x0 = Math.min(...rects.map(r => r.x));
  const y0 = Math.min(...rects.map(r => r.y));
  const x1 = Math.max(...rects.map(r => r.x + r.w));
  const y1 = Math.max(...rects.map(r => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function center(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** An elbow from the side of `a` facing `b` to the side of `b` facing
 *  `a`. */
function elbow(a: Rect, b: Rect): Point[] {
  const ca = center(a);
  const cb = center(b);
  const dx = cb.x - ca.x;
  const dy = cb.y - ca.y;
  if (a === b) {
    const x = a.x + a.w;
    return [
      { x, y: ca.y - 10 },
      { x: x + 30, y: ca.y - 10 },
      { x: x + 30, y: ca.y + 10 },
      { x, y: ca.y + 10 },
    ];
  }
  if (Math.abs(dy) >= Math.abs(dx) * 0.6) {
    const down = dy >= 0;
    const p0 = { x: ca.x, y: down ? a.y + a.h : a.y };
    const p3 = { x: cb.x, y: down ? b.y : b.y + b.h };
    const my = (p0.y + p3.y) / 2;
    return Math.abs(p0.x - p3.x) < 0.5
      ? [p0, p3]
      : [p0, { x: p0.x, y: my }, { x: p3.x, y: my }, p3];
  }
  const right = dx >= 0;
  const p0 = { x: right ? a.x + a.w : a.x, y: ca.y };
  const p3 = { x: right ? b.x : b.x + b.w, y: cb.y };
  const mx = (p0.x + p3.x) / 2;
  return Math.abs(p0.y - p3.y) < 0.5
    ? [p0, p3]
    : [p0, { x: mx, y: p0.y }, { x: mx, y: p3.y }, p3];
}

/** Places a measured document on a grid. */
export function gridLayout(
  doc: DiagramDoc,
  sizes: Sizes,
  options: GridOptions = {}
): Geometry {
  const gapX = options.gapX ?? 70;
  const gapY = options.gapY ?? 80;
  const count = sizes.nodes.length;
  const cols = options.columns ?? Math.max(1, Math.ceil(Math.sqrt(count)));
  const cellW = Math.max(0, ...sizes.nodes.map(n => n.w));
  const rowsH: number[] = [];
  sizes.nodes.forEach((n, i) => {
    const r = Math.floor(i / cols);
    rowsH[r] = Math.max(rowsH[r] ?? 0, n.h);
  });
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const nodes: NodeBox[] = sizes.nodes.map((s, i) => {
    const own = byId.get(s.id);
    const angle = own ? angleOf(doc, own) : 0;
    const flips = own ? flipFields(flipOf(doc, own)) : {};
    if (own?.x !== undefined && own.y !== undefined)
      return {
        id: s.id,
        x: own.x,
        y: own.y,
        w: s.w,
        h: s.h,
        ...(angle === 0 ? {} : { angle }),
        ...flips,
      };
    const r = Math.floor(i / cols);
    const c = i % cols;
    let y = 0;
    for (let k = 0; k < r; k++) y += (rowsH[k] ?? 0) + gapY;
    return {
      id: s.id,
      x: c * (cellW + gapX) + (cellW - s.w) / 2,
      y: y + ((rowsH[r] ?? 0) - s.h) / 2,
      w: s.w,
      h: s.h,
      ...(angle === 0 ? {} : { angle }),
      ...flips,
    };
  });
  const boxes = new Map<Id, Rect>(nodes.map(n => [n.id, rotatedBounds(n)]));
  const titleH = new Map(sizes.groupTitles.map(t => [t.id, t]));
  const groups: GroupBox[] = [];
  const pending = [...(doc.groups ?? [])];
  /* Inner groups first, so an outer frame wraps the inner ones. */
  for (let pass = 0; pass < 8 && pending.length; pass++)
    for (let i = pending.length - 1; i >= 0; i--) {
      const g = pending[i];
      if (!g) continue;
      if (pending.some(o => o.group === g.id)) continue;
      pending.splice(i, 1);
      const title = titleH.get(g.id);
      if (g.collapsed) {
        if (!title) continue;
        const box = {
          id: g.id,
          x: 0,
          y: -title.h - 40,
          w: title.w,
          h: title.h,
        };
        groups.push(box);
        boxes.set(g.id, box);
        continue;
      }
      if (g.x !== undefined && g.y !== undefined && g.w && g.h) {
        const box = { id: g.id, x: g.x, y: g.y, w: g.w, h: g.h };
        groups.push(box);
        boxes.set(g.id, box);
        continue;
      }
      const members = [
        ...doc.nodes.filter(n => n.group === g.id).map(n => boxes.get(n.id)),
        ...(doc.groups ?? [])
          .filter(o => o.group === g.id)
          .map(o => boxes.get(o.id)),
      ].filter((r): r is Rect => r !== undefined);
      const inner = union(members);
      if (!inner) continue;
      const top = (title?.h ?? 0) + 14;
      const box = {
        id: g.id,
        x: inner.x - 20,
        y: inner.y - top,
        w: Math.max(inner.w + 40, title?.w ?? 0),
        h: inner.h + top + 20,
      };
      groups.push(box);
      boxes.set(g.id, box);
    }
  const order = new Map((doc.groups ?? []).map((g, i) => [g.id, i]));
  groups.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const labels = new Map(sizes.edgeLabels.map(l => [l.id, l]));
  const edges: EdgePath[] = [];
  for (const e of doc.edges) {
    const a = boxes.get(e.from);
    const b = boxes.get(e.to);
    if (!a || !b || e.hidden) continue;
    const points = elbow(a, b);
    const path: EdgePath = { id: e.id, points };
    const l = labels.get(e.id);
    if (l?.label) {
      const mid = Math.floor((points.length - 1) / 2);
      const p = points[mid] as Point;
      const q = points[mid + 1] as Point;
      const c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      path.label = {
        x: c.x - l.label.w / 2,
        y: c.y - l.label.h / 2,
        ...l.label,
      };
    }
    edges.push(path);
  }
  const bounds = union([
    ...nodes,
    ...groups,
    ...edges.flatMap(e => e.points.map(p => ({ x: p.x, y: p.y, w: 0, h: 0 }))),
  ]) ?? { x: 0, y: 0, w: 0, h: 0 };
  return { nodes, groups, edges, bounds };
}
