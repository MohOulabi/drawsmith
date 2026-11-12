// Laying a diagram out again for the session: what `tidy` and
// `tidySelection` need laid out (core's `tidyRequest`), laid out through
// the layout worker as the first layout is, and the places found.
//
// The whole diagram is laid out afresh. When some nodes are pinned (locked,
// or in a locked frame), the fresh layout is carried so that the pinned
// nodes are, on average, where they are; then the layout keeper puts them
// back exactly and moves the others only as far as it must to make room.
// A selection is laid out on its own and put back where it was, centred
// on the same point, so nothing else moves.

import type {
  DiagramDoc,
  EdgePath,
  Geometry,
  Id,
  Point,
  Rect,
  ShapeRegistry,
  Sizes,
} from '@drawsmith/core';
import { contextFor, type TidyArgs, tidyRequest } from '@drawsmith/core/edit';
import {
  type LayoutSignal,
  type LayoutWorkerFactory,
  layoutDoc,
} from '@drawsmith/core/layout';
import { boundsOf } from './picture';

/** What a tidy found. */
export interface TidyLayout {
  /** Where each node laid out goes: the top-left corner of its box. */
  places: Record<Id, Point>;
  /** The whole diagram: where everything is drawn, to show as it is.
   *  Absent for a selection, whose picture is drawn from the document. */
  geometry?: Geometry;
  /** Edges with no route in `geometry`, to be drawn straight and routed
   *  once shown. */
  unrouted?: Id[];
}

/** How to lay out. */
export interface TidyOptions {
  shapes: ShapeRegistry;
  worker?: LayoutWorkerFactory | false;
  signal: LayoutSignal;
  /** Above this many edges nothing is routed here: the fresh layout's
   *  routes are kept where they still fit. */
  routeLimit: number;
  /** Where a node is drawn now. */
  box(id: Id): Rect | undefined;
}

function shifted(g: Geometry, dx: number, dy: number): Geometry {
  const r = <T extends Rect>(b: T): T => ({ ...b, x: b.x + dx, y: b.y + dy });
  const p = (q: Point) => ({ x: q.x + dx, y: q.y + dy });
  return {
    nodes: g.nodes.map(r),
    groups: g.groups.map(r),
    edges: g.edges.map(e => {
      const out: EdgePath = { ...e, points: e.points.map(p) };
      if (e.label) out.label = r(e.label);
      if (e.fromLabel) out.fromLabel = r(e.fromLabel);
      if (e.toLabel) out.toLabel = r(e.toLabel);
      return out;
    }),
    bounds: r(g.bounds),
  };
}

function placesOf(g: Geometry, ids: readonly Id[]): Record<Id, Point> {
  const want = new Set(ids);
  const out: Record<Id, Point> = {};
  for (const b of g.nodes) if (want.has(b.id)) out[b.id] = { x: b.x, y: b.y };
  return out;
}

function sameBox(a: Rect | undefined, b: Rect | undefined): boolean {
  return !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w;
}

/** The box round some boxes, or null for none. */
function around(boxes: readonly (Rect | undefined)[]): Rect | null {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const b of boxes) {
    if (!b) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Lays out what a tidy of `doc` (`whole`, or the selection) needs. Null
 * when there is nothing to lay out or the call was cancelled; a string
 * says why layout failed.
 */
export async function layOutTidy(
  doc: DiagramDoc,
  selection: readonly Id[],
  entered: Id | null,
  whole: boolean,
  args: TidyArgs,
  sizes: Sizes,
  o: TidyOptions
): Promise<TidyLayout | string | null> {
  const ctx = contextFor(doc, { selection, entered });
  const req = tidyRequest(ctx, whole, args);
  if (!req) return null;
  const options = {
    shapes: o.shapes,
    signal: o.signal,
    ...(o.worker !== undefined ? { worker: o.worker } : {}),
  };
  const fresh = await layoutDoc(req.doc, sizes, {
    ...options,
    positions: 'fresh',
  });
  if (!fresh.ok)
    return fresh.reason === 'aborted'
      ? null
      : (fresh.notes[0]?.message ?? fresh.reason);
  if (!whole) {
    // Back where the selection was, centred on the same point.
    const was = around(req.nodes.map(o.box));
    const now = around(fresh.geometry.nodes);
    const places = placesOf(fresh.geometry, req.nodes);
    if (!was || !now) return { places };
    const dx = Math.round(was.x + was.w / 2 - (now.x + now.w / 2));
    const dy = Math.round(was.y + was.h / 2 - (now.y + now.h / 2));
    for (const p of Object.values(places)) {
      p.x += dx;
      p.y += dy;
    }
    return { places };
  }
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const freshAt = new Map(fresh.geometry.nodes.map(b => [b.id, b]));
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (const id of req.pinned) {
    const n = nodes.get(id);
    const b = freshAt.get(id);
    if (!b || n?.x === undefined || n.y === undefined) continue;
    sx += n.x - b.x;
    sy += n.y - b.y;
    count++;
  }
  if (count === 0)
    return {
      places: placesOf(fresh.geometry, req.nodes),
      geometry: fresh.geometry,
    };
  const previous = shifted(
    fresh.geometry,
    Math.round(sx / count),
    Math.round(sy / count)
  );
  // Above the routing limit the keeper only places: its edges are hidden,
  // so nothing routes them, and the fresh routes are kept where both ends
  // stayed where the fresh layout put them.
  const many = req.doc.edges.length > o.routeLimit;
  const kept = await layoutDoc(
    many
      ? { ...req.doc, edges: req.doc.edges.map(e => ({ ...e, hidden: true })) }
      : req.doc,
    sizes,
    { ...options, previous }
  );
  if (!kept.ok)
    return kept.reason === 'aborted'
      ? null
      : (kept.notes[0]?.message ?? kept.reason);
  let geometry = kept.geometry;
  const unrouted: Id[] = [];
  if (many) {
    const was = new Map(previous.nodes.map(b => [b.id, b]));
    const now = new Map(kept.geometry.nodes.map(b => [b.id, b]));
    const hidden = new Set(doc.edges.filter(e => e.hidden).map(e => e.id));
    const routes = new Map(previous.edges.map(p => [p.id, p]));
    const edges: EdgePath[] = [];
    for (const e of doc.edges) {
      if (hidden.has(e.id)) continue;
      const route = routes.get(e.id);
      const stayed =
        sameBox(was.get(e.from), now.get(e.from)) &&
        sameBox(was.get(e.to), now.get(e.to));
      if (route && stayed) edges.push(route);
      else unrouted.push(e.id);
    }
    const g = { ...kept.geometry, edges };
    geometry = { ...g, bounds: boundsOf(g) };
  }
  return { places: placesOf(geometry, req.nodes), geometry, unrouted };
}

/** Nodes and frames gliding from where they were to where a tidy put
 *  them, for a binding to animate. */
export interface Glide {
  /** Which glide this is: a new one has a new number. */
  readonly id: number;
  /** Each node and frame that moved or changed size, with its box
   *  before. */
  readonly from: ReadonlyMap<Id, Rect>;
  /** Edges drawn along a new line, which fade in as the nodes arrive. */
  readonly redrawn: ReadonlySet<Id>;
}

function samePoints(a: readonly Point[], b: readonly Point[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => p.x === b[i]?.x && p.y === b[i]?.y)
  );
}

/** What glides from `before` to `after`; null when nothing moved. */
export function planGlide(
  before: Geometry,
  after: Geometry,
  id: number
): Glide | null {
  const was = new Map<Id, Rect>();
  for (const b of [...before.nodes, ...before.groups]) was.set(b.id, b);
  const from = new Map<Id, Rect>();
  for (const b of [...after.nodes, ...after.groups]) {
    const w = was.get(b.id);
    if (w && !(sameBox(w, b) && w.h === b.h)) from.set(b.id, w);
  }
  if (from.size === 0) return null;
  const old = new Map(before.edges.map(e => [e.id, e.points]));
  const redrawn = new Set<Id>();
  for (const e of after.edges) {
    const p = old.get(e.id);
    if (!p || !samePoints(p, e.points)) redrawn.add(e.id);
  }
  return { id, from, redrawn };
}
