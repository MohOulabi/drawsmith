// Laying a diagram out again for the session: what `autoLayout` and
// `autoLayoutSelection` need laid out (core's `autoLayoutRequest`), laid out through
// the layout worker as the first layout is, and the places found.
//
// The whole diagram is laid out afresh. When some nodes are pinned (locked,
// or in a locked frame), the fresh layout is carried so that the pinned
// nodes are, on average, where they are; then the layout keeper puts them
// back exactly and moves the others only as far as it must to make room.
// Backdrops are pinned too, but a layout never moves them, so they say
// nothing about where to carry it: with only backdrops pinned, the diagram
// is put back centred where it was, which keeps it over them.
// A selection is laid out on its own and put back where it was, centred
// on the same point, so nothing else moves. When what is pinned leaves a
// frame no room but over something it does not hold, nothing changes.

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
import { backdropIds } from '@drawsmith/core/document';
import {
  type AutoLayoutArgs,
  type AutoLayoutRequest,
  autoLayoutRequest,
  contextFor,
} from '@drawsmith/core/edit';
import {
  type LayoutDocOptions,
  type LayoutSignal,
  type LayoutWorkerFactory,
  layoutDoc,
} from '@drawsmith/core/layout';
import { sameBox } from '@drawsmith/core/svg';
import { geometryBounds } from './picture';

/** What an auto layout found. */
export interface AutoLayoutResult {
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
export interface AutoLayoutOptions {
  shapes: ShapeRegistry;
  /** How the page reads (`LayoutOptions.reading`). */
  reading?: 'ltr' | 'rtl';
  worker?: LayoutWorkerFactory | false;
  signal: LayoutSignal;
  /** Above this many edges nothing is routed here: the fresh layout's
   *  routes are kept where they still fit. */
  routeLimit: number;
  /** Where a node is drawn now. */
  box(id: Id): Rect | undefined;
  /** The picture as drawn. With it, a selection laid out where it was is
   *  then moved off what is around it by the layout keeper, as the whole
   *  diagram is moved round its locked nodes; without it, it lands where
   *  it was whatever it covers. */
  drawn?: Geometry;
  /** What to say when what is laid out cannot be placed without a frame
   *  covering what it does not hold, because what is pinned leaves no
   *  room: a selection among frames that stay, or the whole diagram round
   *  its locked nodes. Nothing then changes. */
  noRoom?: string;
  /** Tree layouts only: see `LayoutDocOptions.stackLeavesOver`. */
  stackLeavesOver?: number;
  /** The host's own layouts, for a document that asks for one; see
   *  `LayoutDocOptions.layouts`. */
  layouts?: LayoutDocOptions['layouts'];
  /** The layout of a document that names none; see
   *  `LayoutDocOptions.defaultLayout`. */
  defaultLayout?: LayoutDocOptions['defaultLayout'];
  /** The host's own kinds; see `LayoutDocOptions.kinds`. */
  kinds?: LayoutDocOptions['kinds'];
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

/** Whether a box is drawn where it was: the same place, size and angle. */
function stayedAt(a: Rect | undefined, b: Rect | undefined): boolean {
  return !!a && !!b && sameBox(a, b);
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
 * Lays out what an auto layout of `doc` (`whole`, or the selection) needs. Null
 * when there is nothing to lay out or the call was cancelled; a string
 * says why layout failed.
 */
export async function layOutAgain(
  doc: DiagramDoc,
  selection: readonly Id[],
  entered: Id | null,
  whole: boolean,
  args: AutoLayoutArgs,
  sizes: Sizes,
  o: AutoLayoutOptions
): Promise<AutoLayoutResult | string | null> {
  const ctx = contextFor(doc, { selection, entered });
  const req = autoLayoutRequest(ctx, whole, args);
  if (!req) return null;
  const options = {
    shapes: o.shapes,
    signal: o.signal,
    ...(o.worker !== undefined ? { worker: o.worker } : {}),
    ...(o.stackLeavesOver !== undefined
      ? { stackLeavesOver: o.stackLeavesOver }
      : {}),
    ...(o.layouts ? { layouts: o.layouts } : {}),
    ...(o.defaultLayout ? { defaultLayout: o.defaultLayout } : {}),
    ...(o.kinds ? { kinds: o.kinds } : {}),
    ...(o.reading === 'rtl' ? { reading: o.reading } : {}),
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
    if (!o.drawn) return { places };
    return clearOfTheRest(
      doc,
      req,
      o.drawn,
      shifted(fresh.geometry, dx, dy),
      sizes,
      options,
      o.noRoom
    );
  }
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const freshAt = new Map(fresh.geometry.nodes.map(b => [b.id, b]));
  const backdrops = backdropIds(doc);
  let sx = 0;
  let sy = 0;
  let count = 0;
  if (req.pinned.length > 0 && req.pinned.every(id => backdrops.has(id))) {
    const was = around(req.nodes.map(o.box));
    const now = around(req.nodes.map(id => freshAt.get(id)));
    if (was && now) {
      sx = was.x + was.w / 2 - (now.x + now.w / 2);
      sy = was.y + was.h / 2 - (now.y + now.h / 2);
      count = 1;
    }
  }
  for (const id of req.pinned) {
    if (backdrops.has(id)) continue;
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
  // Pinned nodes far apart may leave a frame round one no way but over
  // the other: then nothing changes.
  if (framesOver(doc, kept.geometry).length > 0) return o.noRoom ?? null;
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
        stayedAt(was.get(e.from), now.get(e.from)) &&
        stayedAt(was.get(e.to), now.get(e.to));
      if (route && stayed) edges.push(route);
      else unrouted.push(e.id);
    }
    const g = { ...kept.geometry, edges };
    geometry = { ...g, bounds: geometryBounds(g) };
  }
  return { places: placesOf(geometry, req.nodes), geometry, unrouted };
}

/**
 * The places of a selection laid out on its own and put back where it
 * was (`laid`), moved by the layout keeper only as far as it takes to
 * clear what is around it: everything else keeps its place exactly, the
 * selection's frames are fitted round it, and frames that hold something
 * else as well (a locked node, or a node not selected) are fitted round
 * all they hold and kept clear of the rest. Without this, a selection
 * that came out larger than it was, or a frame left out of the request
 * because it holds a locked node, was drawn over frames it is not part
 * of.
 */
async function clearOfTheRest(
  doc: DiagramDoc,
  req: AutoLayoutRequest,
  drawn: Geometry,
  laid: Geometry,
  sizes: Sizes,
  options: {
    shapes: ShapeRegistry;
    signal: LayoutSignal;
    worker?: LayoutWorkerFactory | false;
  },
  noRoom: string | undefined
): Promise<AutoLayoutResult | string | null> {
  const free = new Set(req.nodes);
  const refit = new Set((req.doc.groups ?? []).map(g => g.id));
  const keeper: DiagramDoc = {
    ...doc,
    nodes: doc.nodes.map(n => {
      if (!free.has(n.id)) return n;
      const { x: _x, y: _y, ...rest } = n;
      return rest;
    }),
    edges: doc.edges.map(e => {
      if (!e.waypoints || !(free.has(e.from) || free.has(e.to))) return e;
      const { waypoints: _w, ...rest } = e;
      return rest;
    }),
    ...(doc.groups
      ? {
          groups: doc.groups.map(g => {
            if (!refit.has(g.id)) return g;
            const { x: _x, y: _y, w: _w, h: _h, ...rest } = g;
            return rest;
          }),
        }
      : {}),
  };
  const at = new Map(laid.nodes.map(b => [b.id, b]));
  const previous: Geometry = {
    ...drawn,
    nodes: drawn.nodes.map(b => at.get(b.id) ?? b),
  };
  const kept = await layoutDoc(keeper, sizes, { ...options, previous });
  if (!kept.ok)
    return kept.reason === 'aborted'
      ? null
      : (kept.notes[0]?.message ?? kept.reason);
  // The keeper cannot move a frame that holds a locked node, nor what is
  // not selected: when the selection still covers a frame it is not part
  // of, nothing changes.
  const before = new Set(framesOver(doc, drawn));
  if (framesOver(doc, kept.geometry).some(k => !before.has(k)))
    return noRoom ?? null;
  return { places: placesOf(kept.geometry, req.nodes) };
}

/** Each frame drawn over a frame neither inside nor round it, or over a
 *  node that is not its member, as `frame node-or-frame`. */
function framesOver(doc: DiagramDoc, g: Geometry): string[] {
  const up = new Map<Id, Id | undefined>();
  for (const x of doc.groups ?? []) up.set(x.id, x.group);
  for (const n of doc.nodes) up.set(n.id, n.group);
  // Whether `a` is inside `b`, at any depth.
  const within = (a: Id, b: Id) => {
    for (let p = up.get(a), d = 0; p && d < 1000; p = up.get(p), d++)
      if (p === b) return true;
    return false;
  };
  // A backdrop lies beneath frames: one over it is no fault.
  const backdrops = backdropIds(doc);
  const out: string[] = [];
  for (const f of g.groups)
    for (const b of [...g.groups, ...g.nodes])
      if (
        !backdrops.has(b.id) &&
        b.id !== f.id &&
        !within(f.id, b.id) &&
        !within(b.id, f.id) &&
        f.x < b.x + b.w - 0.5 &&
        b.x < f.x + f.w - 0.5 &&
        f.y < b.y + b.h - 0.5 &&
        b.y < f.y + f.h - 0.5
      )
        out.push(`${f.id} ${b.id}`);
  return out;
}
