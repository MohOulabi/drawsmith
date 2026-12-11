/* Routing for a document being edited. It keeps one router for the life of
   an editing session so that moving a node reroutes only the edges the move
   affects, a few at a time within a frame's budget while the pointer is
   down, and exactly once it rests or is let go. Each call hands back the
   edge paths that changed, with their labels placed on their lines and
   clear of every label that did not.

   A route is part of the picture. Given the paths a picture shows, the
   router keeps each one an edit does not have to change, point for point
   with its labels: an edge is routed again only when it is new, when an
   end of it moved, was resized or was reconnected, when it was bent, or
   when its route would now pass through or too close to a box that moved,
   grew or appeared. On a side shared with such an edge the other ends hold
   their places where there is room.

   It knows nothing of pointers, frames or any UI framework: the host calls
   `move` when boxes change, `step` once per animation frame, `settle` when
   the work should be finished and `commit` when the edit ends. A read-only
   page never loads it. */

import type { EdgePath, Rect, Size } from '../geometry/types';
import { backdropIds } from '../model/backdrop';
import { END_FIELDS, ENDS } from '../model/ends';
import { laidOutAs } from '../model/layout-of';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../model/types';
import {
  createRouter,
  type EdgeEnd,
  type EdgeRequest,
  type Frame,
  type LabelSlot,
  type Obstacle,
  type Router,
} from '../router';
import { busesOf, type EdgeBuses } from './bus';
import { FRAME_BORDER_COST } from './frames';
import {
  DocRouting,
  foldsOf,
  type RoutingBoxes,
  type RoutingOptions,
  type RoutingSizes,
  routingOf,
  sameDrawn,
} from './input';

/** A node or group's new box, before turning. Width, height and angle
 *  default to the old ones. */
export interface BoxChange {
  id: Id;
  x: number;
  y: number;
  w?: number;
  h?: number;
  /** A node's new angle, in degrees clockwise about the centre of its box;
   *  0 for none. A node turned and nothing else is routed again as one
   *  that was resized. */
  angle?: number;
  /** A node's new flips (`flipX`, `flipY`): true mirrored, false not;
   *  absent keeps the one it had. A node mirrored and nothing else is
   *  routed again as one that was resized. */
  flipX?: boolean;
  flipY?: boolean;
}

/** What a step of rerouting gives back. */
export interface RoutingStep {
  /** True when no edge is left waiting for a new route. */
  done: boolean;
  /** The paths that changed since the last call, in document order. */
  changed: EdgePath[];
}

/** The paths a picture shows, with what they were drawn for, so an editing
 *  router can keep the ones an edit does not have to change. */
export interface DrawnRoutes {
  /** The document the paths were drawn for. */
  doc: DiagramDoc;
  /** The boxes they were drawn among: a `Geometry`'s nodes and groups. */
  boxes: RoutingBoxes;
  /** The edge paths as drawn. */
  paths: readonly EdgePath[];
}

/** A router for one document while it is edited. */
export interface EditRouter {
  /** Every drawn edge's current path, in document order. */
  paths(): EdgePath[];
  /** Tells the router that nodes or group frames moved or were resized.
   *  Edges attached to them, and edges the new boxes come too close to,
   *  are marked; straight and curved edges at a moved end are redrawn at
   *  the next `step`. Nothing is rerouted yet. */
  move(changes: readonly BoxChange[]): void;
  /** Reroutes marked edges until `timeUp` says the frame's time is up (at
   *  least one per call). Edges still waiting keep their old route with
   *  the moved end carried along. */
  step(timeUp?: () => boolean): RoutingStep;
  /** Reroutes every marked edge exactly and settles the edges this edit
   *  changed, for when a drag rests or ends, sliding their stretches that
   *  run beside a frame border off it where nothing else changes. Gives
   *  back the paths that changed; nothing when nothing changed since the
   *  last call. */
  settle(): EdgePath[];
  /** Ends an edit: the edges it changed are kept as they are from now
   *  on, as every other edge is. */
  commit(): void;
  /** Tells the router that edges have new waypoints (or none), or new
   *  places along their sides: they are marked and drawn through them at
   *  the next `step`. Their labels stay where they were while that spot is
   *  on or beside the new line and free, as `labelled` places them. */
  reshape(edges: readonly DiagramEdge[]): void;
  /** Edge `id` drawn through `points` as given, with its end labels and
   *  its middle label placed as they will be once `reshape` draws it
   *  through those points: what a line being bent by hand shows while it
   *  is dragged, so nothing moves when it is dropped. Routes nothing; the
   *  other edges' labels stay as they are. Undefined for an edge it does
   *  not draw. */
  labelled(id: Id, points: readonly Point[]): EdgePath | undefined;
}

function same(a: EdgePath | undefined, b: EdgePath): boolean {
  if (!a || a.points.length !== b.points.length) return false;
  if (a.dashFrom !== b.dashFrom) return false;
  for (let i = 0; i < a.points.length; i++) {
    const p = a.points[i];
    const q = b.points[i];
    if (!p || !q || p.x !== q.x || p.y !== q.y) return false;
  }
  return true;
}

/** Whether two readings of a line's end hold it the same way: fixed or
 *  not, at a side's middle or not, and leaving by the same sides. */
function sameHold(a: EdgeEnd, b: EdgeEnd): boolean {
  return (
    !a.port === !b.port &&
    a.middle === b.middle &&
    (a.sides ?? []).join() === (b.sides ?? []).join()
  );
}

function sameSize(a: Size | undefined, b: Size | undefined): boolean {
  return a === b || (!!a && !!b && a.w === b.w && a.h === b.h);
}

function samePoints(
  a: readonly Point[] | undefined,
  b: readonly Point[] | undefined
): boolean {
  if (!a?.length || !b?.length) return !a?.length && !b?.length;
  return (
    a.length === b.length &&
    a.every((p, i) => p.x === b[i]?.x && p.y === b[i]?.y)
  );
}

/** Whether a polyline comes within `by` of a box. */
function near(points: readonly Point[], r: Rect, by: number): boolean {
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i] as Point;
    const q = points[i + 1] as Point;
    if (
      Math.max(p.x, q.x) > r.x - by &&
      Math.min(p.x, q.x) < r.x + r.w + by &&
      Math.max(p.y, q.y) > r.y - by &&
      Math.min(p.y, q.y) < r.y + r.h + by
    )
      return true;
  }
  return false;
}

/** Whether the box round `points` meets `r`: a route that may have gone
 *  round it. */
function spans(points: readonly Point[], r: Rect): boolean {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return x1 > r.x && x0 < r.x + r.w && y1 > r.y && y0 < r.y + r.h;
}

/** The fields of an edge that decide its route, besides its ends and
 *  their sides and places (which a folded end does not have). */
const SHAPING = [
  'loopSide',
  'fromHead',
  'toHead',
  'variant',
  'messageType',
] as const;

/**
 * The drawn paths an edit leaves as they are, by edge id, for `r` read
 * from the document after the edit, and the ids of those whose labels
 * change size and are placed again on the same line.
 */
function keptOf(
  r: DocRouting,
  drawn: DrawnRoutes,
  margin: number
): { kept: Map<Id, EdgePath>; relabel: Set<Id>; replaced: Set<Id> } {
  const kept = new Map<Id, EdgePath>();
  const relabel = new Set<Id>();
  const replaced = new Set<Id>();
  // Boxes before turning, with their angles, on both sides.
  const was = new Map<Id, Rect & { angle?: number }>();
  for (const b of drawn.boxes.nodes) was.set(b.id, b);
  for (const b of drawn.boxes.groups) was.set(b.id, b);
  const fold = foldsOf(drawn.doc);
  const nodeWas = new Map(drawn.doc.nodes.map(n => [n.id, n]));
  const nodeNow = new Map(r.doc.nodes.map(n => [n.id, n]));
  const collapsedWas = new Set(
    (drawn.doc.groups ?? []).filter(g => g.collapsed).map(g => g.id)
  );
  // Boxes in the way that moved, grew, appeared or changed shape.
  const fresh = r.nodes.filter(n => {
    const node = nodeNow.get(n.id);
    return (
      !sameDrawn(was.get(n.id), r.ownBox(n.id) ?? n) ||
      fold.has(n.id) ||
      (node ? node.shape !== nodeWas.get(n.id)?.shape : !collapsedWas.has(n.id))
    );
  });
  // A node sent behind the lines no longer stands in the way, and one
  // brought in front does: the edges near it are routed again.
  const backWas = backdropIds(drawn.doc);
  const turned: Rect[] = [];
  if (backWas.size > 0 || r.backdrops.size > 0)
    for (const n of r.doc.nodes) {
      const box = r.boxes.get(n.id);
      if (box && backWas.has(n.id) !== r.backdrops.has(n.id)) turned.push(box);
    }
  const paths = new Map(drawn.paths.map(p => [p.id, p]));
  const edges = new Map(drawn.doc.edges.map(e => [e.id, e]));
  const nowOf = (id: Id) => r.ownBox(id) ?? r.boxes.get(id);
  // A line whose bus gained or lost a member is drawn again with it.
  const busesWas = busesOf(drawn.doc, r.shapes, fold);
  const members: [Map<string, string>, Map<string, string>] = [
    busMembers(busesWas),
    busMembers(r.buses),
  ];
  for (const e of r.edges) {
    const path = paths.get(e.id);
    const o = edges.get(e.id);
    if (!path || !o) continue;
    if (
      ENDS.some(w => {
        const { port, at } = END_FIELDS[w];
        const end = fold.get(o[w]) ?? o[w];
        // A folded end has no port and no place.
        const kept = end === o[w];
        return (
          end !== e[w] ||
          (kept ? o[port] : undefined) !== e[port] ||
          (kept ? o[at] : undefined) !== e[at]
        );
      }) ||
      SHAPING.some(k => o[k] !== e[k]) ||
      o.style?.strokeWidth !== e.style?.strokeWidth ||
      routingOf(drawn.doc, o) !== routingOf(r.doc, e) ||
      !sameBuses(busesWas, r.buses, members, e.id) ||
      !samePoints(o.waypoints, e.waypoints) ||
      !sameDrawn(was.get(e.from), nowOf(e.from)) ||
      !sameDrawn(was.get(e.to), nowOf(e.to)) ||
      fresh.some(
        b => b.id !== e.from && b.id !== e.to && near(path.points, b, margin)
      ) ||
      turned.some(b => near(path.points, b, margin) || spans(path.points, b))
    )
      continue;
    kept.set(e.id, path);
    const l = r.labels.get(e.id);
    if (
      !sameSize(path.label, l?.label) ||
      !sameSize(path.fromLabel, l?.fromLabel) ||
      !sameSize(path.toLabel, l?.toLabel)
    )
      relabel.add(e.id);
    // A label given a place by hand, or given back, goes where that says,
    // not where it was.
    if (o.labelAt !== e.labelAt || o.labelOffset !== e.labelOffset) {
      relabel.add(e.id);
      replaced.add(e.id);
    }
  }
  return { kept, relabel, replaced };
}

/** Each bus's members, by name, as one string. */
function busMembers(buses: ReadonlyMap<Id, EdgeBuses>): Map<string, string> {
  const lists = new Map<string, Id[]>();
  for (const [id, b] of buses)
    for (const name of [b.from, b.to])
      if (name !== undefined) lists.set(name, [...(lists.get(name) ?? []), id]);
  return new Map([...lists].map(([k, v]) => [k, v.sort().join('\n')]));
}

/** Whether a line's ends ride the same buses, with the same members, in
 *  two readings of a document. */
function sameBuses(
  was: ReadonlyMap<Id, EdgeBuses>,
  now: ReadonlyMap<Id, EdgeBuses>,
  members: [Map<string, string>, Map<string, string>],
  id: Id
): boolean {
  const a = was.get(id);
  const b = now.get(id);
  if (a?.from !== b?.from || a?.to !== b?.to) return false;
  for (const name of [a?.from, a?.to])
    if (name !== undefined && members[0].get(name) !== members[1].get(name))
      return false;
  return true;
}

/** Options for `createEditRouter`: routing's own, and the routes a
 *  picture shows. */
export interface CreateEditRouterOptions extends RoutingOptions {
  /** The paths a picture shows, for this document or for it before an
   *  edit. Absent: every edge is routed afresh. */
  drawn?: DrawnRoutes;
}

/**
 * A router for `doc` as laid out in `boxes` (a `Geometry`'s nodes and
 * groups), whose labels have the sizes in `sizes`. Without `drawn`, its
 * first paths are the ones `routeDoc` gives for the same input, with
 * `borderCost` at `FRAME_BORDER_COST` where frames are drawn and the
 * options give none. With `drawn`, the paths a picture shows (for this
 * document, or for it before an edit), it keeps every drawn path the
 * difference between the two does not have to change, and routes the rest
 * round them. Lines routed again in an edit pay for running beside a frame
 * border, and `settle` slides their stretches still beside one off it where
 * nothing else changes, as a fresh layout does; no other line is touched.
 */
export function createEditRouter(
  doc: DiagramDoc,
  boxes: RoutingBoxes,
  sizes: RoutingSizes,
  options: CreateEditRouterOptions = {}
): EditRouter {
  const { drawn: shown, ...routing } = options;
  // The picture's document is read under the host's default layout too.
  const drawn = shown && { ...shown, doc: laidOutAs(shown.doc, routing) };
  const r = new DocRouting(doc, boxes, sizes, routing);
  const input = r.input();
  const { kept, relabel, replaced } = drawn
    ? keptOf(r, drawn, (r.options.margin ?? 12) - 0.5)
    : {
        kept: new Map<Id, EdgePath>(),
        relabel: new Set<Id>(),
        replaced: new Set<Id>(),
      };
  for (const req of input.edges) {
    const path = kept.get(req.id);
    if (path) req.route = path.points.map(p => ({ x: p.x, y: p.y }));
  }
  const requests = new Map<Id, EdgeRequest>(input.edges.map(e => [e.id, e]));
  // Where frames are drawn, a search pays for running beside a border, as
  // a fresh layout's does when it keeps off borders.
  const router: Router = createRouter(input, {
    ...(r.frames.length > 0 ? { borderCost: FRAME_BORDER_COST } : {}),
    ...r.options,
  });
  const current = new Map<Id, EdgePath>();
  /** The router's route each path was made from, so a route the router
   *  did not touch is not read again. */
  const seen = new Map<Id, readonly Point[]>();
  const frames = new Set(
    [...(input.frames ?? []), ...(input.targets ?? [])].map(f => f.id)
  );
  const nodes = new Set(r.nodes.map(n => n.id));
  /** Plain edges with an end that moved, to redraw at the next step. */
  const plainDirty = new Set<Id>();
  /** The paths edges had before this edit changed them: an edge whose
   *  line comes back to where it was gets its label back too. */
  const before = new Map<Id, EdgePath>();
  /** Edges reshaped by hand in this edit, with the centre their label had
   *  before, which it keeps while it can. */
  const shaped = new Map<Id, Point>();
  /** Edges at what moved in this edit, with where their label's centre
   *  would be had nothing but the move touched it: where it was, or
   *  carried with a line whose two ends moved together. The label keeps
   *  it while it can, as a reshaped line's does. */
  const carried = new Map<Id, Point>();
  /** Edges routed again in this edit whose line is not the one they had
   *  before it: the ones `settle` slides off frame borders. */
  const rerouted = new Set<Id>();

  const centre = (l: Rect | undefined): Point | undefined =>
    l && { x: l.x + l.w / 2, y: l.y + l.h / 2 };

  const collect = (again: ReadonlySet<Id> = new Set()): EdgePath[] => {
    const routes = router.routes();
    const fresh = new Map<Id, EdgePath>();
    const slots = new Map<Id, LabelSlot[]>();
    const edgeById = new Map(r.edges.map(e => [e.id, e]));
    for (const route of routes) {
      const e = edgeById.get(route.id);
      if (!e) continue;
      if (route.slots) slots.set(route.id, route.slots);
      if (again.has(route.id) || seen.get(route.id) === route.points) continue;
      seen.set(route.id, route.points);
      const path = r.path(route, e);
      if (!same(current.get(route.id), path)) fresh.set(route.id, path);
    }
    for (const id of plainDirty) {
      const e = edgeById.get(id);
      const path = e && r.plain(e);
      if (path) fresh.set(id, path);
    }
    plainDirty.clear();
    // Kept lines whose labels changed size: the labels go again.
    for (const id of again) {
      const path = current.get(id);
      const e = edgeById.get(id);
      if (path && e && !fresh.has(id))
        fresh.set(id, r.path({ id, points: path.points }, e));
    }
    if (fresh.size === 0) return [];
    const place = new Set<Id>();
    for (const [id, p] of fresh) {
      const was = before.get(id);
      if (was && same(was, p) && !again.has(id)) fresh.set(id, was);
      else place.add(id);
    }
    // Labels of the edges that did not change stay where they are, and
    // the new ones go on their own lines, clear of them.
    const taken: Rect[] = [];
    for (const [id, p] of current)
      if (!place.has(id) && p.label)
        taken.push(fresh.get(id)?.label ?? p.label);
    const all = r.edges
      .map(e => fresh.get(e.id) ?? current.get(e.id))
      .filter((p): p is EdgePath => p !== undefined);
    // A kept line whose label only changed size keeps the label's centre
    // while that spot is still free for it.
    const keep = new Map<Id, Point>();
    for (const id of again) {
      const c = centre(current.get(id)?.label);
      if (c && place.has(id) && !replaced.has(id)) keep.set(id, c);
    }
    // A line reshaped by hand is placed as `labelled` placed it while it
    // was dragged: from its label's centre before, with no slots, which
    // only a route the router searched has.
    // A line routed again because something moved keeps its label's
    // centre while that spot is on it and free, carried with it when its
    // two ends moved together; else the label takes the free spot on the
    // line nearest it.
    const keepOnLine = new Set<Id>();
    for (const [id, c] of carried)
      if (place.has(id)) {
        keep.set(id, c);
        keepOnLine.add(id);
      }
    for (const id of place)
      if (!keep.has(id) && !replaced.has(id)) {
        const c = centre(current.get(id)?.label);
        if (c) {
          keep.set(id, c);
          keepOnLine.add(id);
        }
      }
    for (const [id, c] of shaped)
      if (place.has(id)) {
        keep.set(id, c);
        keepOnLine.delete(id);
        slots.delete(id);
      }
    r.placeLabels(all, slots, {
      only: place,
      taken,
      onLine: true,
      keep,
      keepOnLine,
    });
    for (const [id, p] of fresh) {
      const was = current.get(id);
      if (was && !before.has(id)) before.set(id, was);
      current.set(id, p);
      if (!r.routed.has(id) || again.has(id)) continue;
      const first = before.get(id);
      if (first && same(first, p)) rerouted.delete(id);
      else rerouted.add(id);
    }
    return r.edges
      .map(e => fresh.get(e.id))
      .filter((p): p is EdgePath => p !== undefined);
  };

  /** Slides the stretches of the edges routed again in this edit that run
   *  beside a frame border off it, where nothing else changes, as a fresh
   *  layout does; every other line stays as drawn. Their labels are placed
   *  again on the slid lines. Gives the ids of the edges it changed. */
  const keepOffFrames = (): Set<Id> => {
    const out = new Set<Id>();
    if (r.frames.length === 0 || rerouted.size === 0) return out;
    // A line bent by hand keeps the shape it was given.
    const free = new Set<Id>();
    for (const e of r.edges)
      if (rerouted.has(e.id) && !e.waypoints?.length) free.add(e.id);
    if (free.size === 0) return out;
    // Copies, so the paths already handed out never change.
    const all = r.edges
      .map(e => current.get(e.id))
      .filter((p): p is EdgePath => p !== undefined)
      .map(p => ({ ...p }));
    const slid = r.keepOffFrames(all, free);
    for (const id of slid.slides.keys()) out.add(id);
    for (const id of slid.reshaped) out.add(id);
    if (out.size === 0) return out;
    const taken: Rect[] = [];
    const keep = new Map<Id, Point>();
    for (const p of all) {
      const c = centre(current.get(p.id)?.label);
      if (!out.has(p.id)) {
        if (p.label) taken.push(p.label);
      } else if (c) keep.set(p.id, c);
    }
    r.placeLabels(all, new Map(), {
      only: out,
      taken,
      onLine: true,
      keep,
      keepOnLine: new Set(keep.keys()),
    });
    for (const p of all) if (out.has(p.id)) current.set(p.id, p);
    return out;
  };

  if (drawn) {
    for (const route of router.routes()) {
      const path = kept.get(route.id);
      if (!path) continue;
      current.set(route.id, path);
      seen.set(route.id, route.points);
    }
    for (const e of r.edges) {
      if (r.routed.has(e.id)) continue;
      const path = kept.get(e.id);
      if (path) current.set(e.id, path);
      else plainDirty.add(e.id);
    }
    collect(relabel);
  } else {
    const routes = router.routes();
    for (const route of routes) seen.set(route.id, route.points);
    for (const p of r.read(routes)) current.set(p.id, p);
  }

  return {
    paths() {
      return r.edges
        .map(e => current.get(e.id))
        .filter((p): p is EdgePath => p !== undefined);
    },
    move(changes) {
      const moved: (Obstacle | Frame)[] = [];
      const ids = new Set<Id>();
      /** How far each box moved, for labels carried with their lines. */
      const shift = new Map<Id, Point>();
      const barsWere = r.bars();
      for (const c of changes) {
        const was = r.ownBox(c.id) ?? r.boxes.get(c.id);
        if (!was) continue;
        shift.set(c.id, { x: c.x - was.x, y: c.y - was.y });
        const box = r.place(c) as Rect;
        ids.add(c.id);
        if (frames.has(c.id))
          moved.push({ id: c.id, x: box.x, y: box.y, w: box.w, h: box.h });
        else if (nodes.has(c.id)) moved.push(r.obstacle(c.id, box));
      }
      r.boxesChanged();
      for (const e of r.edges) {
        if (!ids.has(e.from) && !ids.has(e.to)) continue;
        const was = carried.get(e.id) ?? centre(current.get(e.id)?.label);
        if (was) {
          const a = shift.get(e.from);
          const b = shift.get(e.to);
          carried.set(
            e.id,
            a && b && a.x === b.x && a.y === b.y
              ? { x: was.x + a.x, y: was.y + a.y }
              : was
          );
        }
        const req = requests.get(e.id);
        if (!req) {
          plainDirty.add(e.id);
          continue;
        }
        /* A fixed end is a point on the canvas; the router keeps it
           where it was given, so the point of a moved or resized node is
           worked out again here, in the request the router holds. A node
           that turned can change how an end is held (a side's middle
           becomes a fixed point that turns with it) and the side it
           leaves by: such an end is taken whole. */
        const now = r.request(e);
        for (const k of ['from', 'to'] as const) {
          if (!sameHold(req[k], now[k])) req[k] = now[k];
          else if (now[k].port) req[k].port = now[k].port;
        }
      }
      /* The ends on a bar are spread in the order of their other ends, so
         a box that moved can move the ends of lines it is not on. */
      const respread: Id[] = [];
      for (const id of r.barMoves(barsWere)) {
        const e = r.edges.find(x => x.id === id);
        const req = requests.get(id);
        if (!e || !req) {
          plainDirty.add(id);
          continue;
        }
        const now = r.request(e);
        req.from = now.from;
        req.to = now.to;
        if (!ids.has(e.from) && !ids.has(e.to)) {
          delete req.route;
          respread.push(id);
        }
      }
      router.move(moved);
      if (respread.length > 0) router.reroute(respread);
    },
    step(timeUp) {
      const done = router.step(timeUp);
      return { done, changed: collect() };
    },
    settle() {
      router.settle();
      const changed = collect();
      const slid = keepOffFrames();
      if (slid.size === 0) return changed;
      const ids = new Set(changed.map(p => p.id));
      return r.edges
        .filter(e => ids.has(e.id) || slid.has(e.id))
        .map(e => current.get(e.id))
        .filter((p): p is EdgePath => p !== undefined);
    },
    commit() {
      router.commit();
      rerouted.clear();
      replaced.clear();
      before.clear();
      shaped.clear();
      carried.clear();
    },
    labelled(id, points) {
      const e = r.edges.find(x => x.id === id);
      if (!e || points.length < 2) return undefined;
      const path = r.path({ id, points: points.map(p => ({ ...p })) }, e);
      const taken: Rect[] = [];
      for (const [other, p] of current)
        if (other !== id && p.label) taken.push(p.label);
      const all = r.edges
        .map(x => (x.id === id ? path : current.get(x.id)))
        .filter((p): p is EdgePath => p !== undefined);
      const c = shaped.get(id) ?? centre(current.get(id)?.label);
      r.placeLabels(all, new Map(), {
        only: new Set([id]),
        taken,
        onLine: true,
        ...(c ? { keep: new Map([[id, c]]) } : {}),
      });
      return path;
    },
    reshape(edges) {
      const marked: Id[] = [];
      for (const next of edges) {
        if (!shaped.has(next.id)) {
          const c = centre(current.get(next.id)?.label);
          if (c) shaped.set(next.id, c);
        }
        const i = r.edges.findIndex(e => e.id === next.id);
        const was = r.edges[i];
        if (!was) continue;
        // Folded ends stay as they were read.
        const edge: DiagramEdge = { ...was };
        if (next.waypoints) edge.waypoints = next.waypoints;
        else delete edge.waypoints;
        // A place is along a side: the side comes with it.
        for (const end of ENDS) {
          const { port, at } = END_FIELDS[end];
          if (was[end] === next[end]) {
            if (next[port] === undefined) delete edge[port];
            else edge[port] = next[port];
            if (next[at] === undefined) delete edge[at];
            else edge[at] = next[at];
          }
        }
        r.edges[i] = edge;
        const req = requests.get(next.id);
        if (!req) {
          plainDirty.add(next.id);
          continue;
        }
        if (next.waypoints?.length)
          req.waypoints = next.waypoints.map(p => ({ x: p.x, y: p.y }));
        else delete req.waypoints;
        const now = r.request(edge);
        req.from = now.from;
        req.to = now.to;
        delete req.route;
        marked.push(next.id);
      }
      router.reroute(marked);
    },
  };
}
