// Bending an edge by hand.
//
// The one selected edge shows a handle at each bend of its route and a
// smaller one at the middle of each segment. On an orthogonal edge a
// segment's handle slides the segment sideways, its neighbours stretching,
// and a bend's handle slides the two segments that meet there; the end
// segments stay on their nodes, never shorter than the router's run for
// their end, and one slid off its node gets the bends that bring it back
// to the outline, or stops at the side's end where those would make the
// line turn back. On a straight or curved edge a segment's handle makes a
// new bend and a bend's handle moves it.
//
// While the pointer moves, the edge is drawn along the dragged route each
// frame without the router. On release the route, with bends that lie in
// line removed, is written as the edge's waypoints, and an end slid along
// its side gets that side and its place there (`reconnect` with `at`), in
// one undo step; the session routes it through them. An end that cannot
// be given a place (connecting is off, it is on a group, or on a named
// port) stays where it was while the drag runs, and the bends take the
// line to where it was dragged. Escape puts the route back. A double
// click on a bend removes it.

import type {
  DiagramDoc,
  DiagramEdge,
  EdgePath,
  Id,
  Point,
  Rect,
  Side,
} from '@drawsmith/core';
import { lookup, reconnect, setWaypoints } from '@drawsmith/core/edit';
import { endRuns, fixedEnd, routingOf } from '@drawsmith/core/routing/edit';
import {
  createSnap,
  type SnapBox,
  type SnapGuide,
  type Snapper,
} from '../../../snap';
import { labeled, throughPath } from '../carry';
import type { BendHandle } from '../overlay';
import type { Picture } from '../picture';
import { HANDLE_HIT } from './resize';
import { shownGuides, snapOptions, stillBoxes } from './snapping';
import type { GestureFactory, LiveEdit, PointerInput, Target } from './types';

/** Side of the square round a bend handle that a press finds it in, in
 *  screen pixels. */
export const BEND_HIT = 24;
/** A segment shorter than this on screen, in pixels, shows no handle at
 *  its middle. */
const SHORT_SEGMENT = 32;
/** The straight run kept at an end when none is given: what the router
 *  keeps for the largest head at the usual stroke. */
const RUN = 36;
/** How far from a corner of its node an end may slide, in canvas units. */
const INSET = 12;

export type Routing = 'orthogonal' | 'straight' | 'curved';

/** How an edge is drawn, as the scene decides when it does not say. */
export function edgeRouting(doc: DiagramDoc, e: DiagramEdge): Routing {
  return routingOf(doc, e);
}

/** Which handle: a bend by its point's index, or the middle of the
 *  segment from point `index`. */
export interface BendAt {
  index: number;
  middle: boolean;
}

function same(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
}

/** The points of a route without repeats and without bends that lie on
 *  the straight line between their neighbours. */
export function tidy(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && same(last, p)) continue;
    const before = out[out.length - 2];
    if (last && before) {
      const cross =
        (last.x - before.x) * (p.y - last.y) -
        (last.y - before.y) * (p.x - last.x);
      const ahead =
        (last.x - before.x) * (p.x - last.x) +
          (last.y - before.y) * (p.y - last.y) >=
        0;
      const len = Math.hypot(p.x - before.x, p.y - before.y) || 1;
      if (Math.abs(cross) / len < 0.01 && ahead) out.pop();
    }
    out.push({ x: p.x, y: p.y });
  }
  return out;
}

/** Whether a segment runs across rather than up and down. */
function across(a: Point, b: Point): boolean {
  return Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
}

/** Where the middle handle of the segment from `i` sits: halfway along
 *  it (along the curve for a curved edge). */
function middleOf(
  points: readonly Point[],
  i: number,
  routing: Routing
): Point {
  const a = points[i] as Point;
  const b = points[i + 1] as Point;
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (routing !== 'curved' || points.length < 3) return m;
  // Halfway along the Catmull-Rom piece the scene draws.
  const p0 = points[i - 1] ?? a;
  const p3 = points[i + 2] ?? b;
  return {
    x: m.x + (b.x - p0.x - (p3.x - a.x)) / 16,
    y: m.y + (b.y - p0.y - (p3.y - a.y)) / 16,
  };
}

function inside(r: Rect, p: Point, pad: number): boolean {
  return (
    p.x >= r.x - pad &&
    p.x <= r.x + r.w + pad &&
    p.y >= r.y - pad &&
    p.y <= r.y + r.h + pad
  );
}

/**
 * The handles of a route drawn `routing`, at `zoom`: one at each bend,
 * and one at the middle of each segment long enough on screen. A middle
 * handle the edge's label would cover moves along its segment clear of
 * it, or is left out, so a double click on the label still edits it.
 */
export function bendHandles(
  points: readonly Point[],
  routing: Routing,
  zoom: number,
  label?: Rect,
  waypoints: readonly Point[] = []
): BendHandle[] {
  const out: BendHandle[] = [];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i] as Point;
    // A corner at one of the line's waypoints is a bend a person set.
    const set = waypoints.some(
      w => Math.abs(w.x - p.x) <= 0.5 && Math.abs(w.y - p.y) <= 0.5
    );
    out.push({ index: i, middle: false, x: p.x, y: p.y, set });
  }
  const pad = BEND_HIT / 2 / zoom;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    if (Math.hypot(b.x - a.x, b.y - a.y) * zoom < SHORT_SEGMENT) continue;
    const m = middleOf(points, i, routing);
    let at: Point | null = m;
    if (label && inside(label, m, pad)) {
      at = null;
      for (const t of [0.2, 0.8]) {
        const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        if (!inside(label, q, pad)) {
          at = q;
          break;
        }
      }
    }
    if (at) out.push({ index: i, middle: true, x: at.x, y: at.y, set: false });
  }
  return out;
}

function set(p: Point, k: 'x' | 'y', v: number): Point {
  return k === 'x' ? { x: v, y: p.y } : { x: p.x, y: v };
}

/** Where an end may slide along the side it leaves `box` by, with the
 *  route's first stretch from `a` to `b`: the side runs along `k`, from
 *  `lo` to `hi` less the inset at each corner. */
function sideRange(
  a: Point,
  b: Point,
  box: Rect
): { k: 'x' | 'y'; lo: number; hi: number } {
  const k = across(a, b) ? 'y' : 'x';
  const lo = k === 'x' ? box.x : box.y;
  const hi = lo + (k === 'x' ? box.w : box.h);
  const inset = Math.min(INSET, (hi - lo) / 4);
  return { k, lo: lo + inset, hi: hi - inset };
}

/**
 * The first point of `moved` back on `box` when it slid off the side it
 * leaves by: the end stays on the side, as near as it can, and two bends
 * take the route out of it and across to where it was dragged. With
 * `hold`, the end stays where it was on the side however far it slid.
 * `was` is the route before the drag.
 */
function keepOn(
  moved: Point[],
  was: readonly Point[],
  box: Rect | undefined,
  stub: number,
  hold = false
): Point[] {
  const a = was[0] as Point;
  const b = was[1] as Point;
  const q = moved[0] as Point;
  if (!box || same(q, a)) return moved;
  // The side runs along `k`; the route leaves it along `o`.
  const { k, lo, hi } = sideRange(a, b, box);
  const o = k === 'x' ? 'y' : 'x';
  if (!hold && q[k] >= lo && q[k] <= hi) return moved;
  const at = hold ? a[k] : Math.min(hi, Math.max(lo, q[k]));
  const out = Math.sign(b[o] - a[o]) || 1;
  const depth = a[o] + out * stub;
  const end = set(a, k, at);
  const j1 = set(end, o, depth);
  const j2 = set(j1, k, q[k]);
  // The segment after the new bends moves out beyond them where it was
  // nearer the node, so the route never doubles back; the far end stays.
  const rest = moved.slice(1).map(p => ({ x: p.x, y: p.y }));
  const near = rest[0]?.[o];
  if (near !== undefined && (near - depth) * out < 0)
    for (let i = 0; i < rest.length - 1; i++) {
      const p = rest[i] as Point;
      if (p[o] !== near) break;
      p[o] = depth;
    }
  return [end, j1, j2, ...rest];
}

/** How an orthogonal slide treats the two ends of its route. */
export interface SlideEnds {
  /** The straight run each end keeps, `from` end first: the router's run
   *  for it (`endRuns`). Absent: 36 units at each. */
  runs?: readonly [number, number];
  /** Which ends stay where they are on their sides, `from` end first. */
  hold?: readonly [boolean, boolean];
}

/** Whether a route goes back the way it came along either axis: some
 *  stretch runs one way and a later one the other. */
function turnsBack(points: readonly Point[]): boolean {
  for (const k of ['x', 'y'] as const) {
    let way = 0;
    for (let i = 1; i < points.length; i++) {
      const d = (points[i] as Point)[k] - (points[i - 1] as Point)[k];
      if (Math.abs(d) < 0.01) continue;
      if (way !== 0 && Math.sign(d) !== way) return true;
      way = Math.sign(d);
    }
  }
  return false;
}

/**
 * An orthogonal route after a drag: the segments `segments` (by the index
 * of their first point) slide square to themselves by `by`, their
 * neighbours stretching. A segment beside an end segment keeps that end's
 * straight run (or what it had, if shorter), and an end segment slid off
 * its node keeps its end on the node with two more bends, unless those
 * would make the line turn back on itself, when the slide stops at the
 * side's end. `ends` are the boxes at the two ends.
 */
export function slideSegments(
  points: readonly Point[],
  segments: readonly number[],
  by: Point,
  ends: readonly [Rect | undefined, Rect | undefined],
  opts: SlideEnds = {}
): Point[] {
  const out = slid(points, segments, by, ends, opts, false);
  if (!turnsBack(out) || turnsBack(points)) return out;
  return slid(points, segments, by, ends, opts, true);
}

function slid(
  points: readonly Point[],
  segments: readonly number[],
  by: Point,
  ends: readonly [Rect | undefined, Rect | undefined],
  opts: SlideEnds,
  stop: boolean
): Point[] {
  const n = points.length;
  const last = n - 2;
  const runs = opts.runs ?? [RUN, RUN];
  const hold = opts.hold ?? [false, false];
  const q = points.map(p => ({ x: p.x, y: p.y }));
  for (const s of segments) {
    const a = points[s];
    const b = points[s + 1];
    if (!a || !b) continue;
    const k = across(a, b) ? 'y' : 'x';
    let v = by[k];
    for (const e of [0, last]) {
      const shared = e === s - 1 ? s : e === s + 1 ? s + 1 : -1;
      if (shared < 0 || e === s) continue;
      const end = (e === 0 ? points[0] : points[n - 1]) as Point;
      const run = (points[shared] as Point)[k] - end[k];
      const least = Math.min(e === 0 ? runs[0] : runs[1], Math.abs(run));
      v = run >= 0 ? Math.max(v, least - run) : Math.min(v, -least - run);
    }
    // Stopped at the side's end: an end segment slides no further than its
    // end can go along its side.
    if (stop)
      for (const [e, i] of [
        [0, 0],
        [last, n - 1],
      ] as const) {
        const box = ends[e === 0 ? 0 : 1];
        if (s !== e || !box || hold[e === 0 ? 0 : 1]) continue;
        const end = points[i] as Point;
        const next = points[i === 0 ? 1 : n - 2] as Point;
        const r = sideRange(end, next, box);
        if (r.k !== k) continue;
        v = Math.min(Math.max(v, r.lo - end[k]), r.hi - end[k]);
      }
    (q[s] as Point)[k] = a[k] + v;
    (q[s + 1] as Point)[k] = b[k] + v;
  }
  const head = points[0] as Point;
  const tail = points[n - 1] as Point;
  const gap = Math.abs(tail.x - head.x) + Math.abs(tail.y - head.y);
  const stub = (run: number) => (n === 2 ? Math.min(run, gap / 3) : run);
  const front = keepOn(q, points, ends[0], stub(runs[0]), hold[0]);
  const back = keepOn(
    front.slice().reverse(),
    points.slice().reverse(),
    ends[1],
    stub(runs[1]),
    hold[1]
  );
  return back.reverse();
}

/** An orthogonal route after handle `at` moved by `by`. */
export function dragOrthogonal(
  points: readonly Point[],
  at: BendAt,
  by: Point,
  ends: readonly [Rect | undefined, Rect | undefined],
  opts: SlideEnds = {}
): Point[] {
  const segments = at.middle ? [at.index] : [at.index - 1, at.index];
  return slideSegments(points, segments, by, ends, opts);
}

/** A straight or curved route after handle `at`, which was at `from`,
 *  moved to `to`: a middle handle makes a new bend there, a bend moves.
 *  The ends meet their boxes in the middle of the side facing the next
 *  point, as the plain line between two boxes does. */
export function dragPlain(
  points: readonly Point[],
  at: BendAt,
  to: Point,
  a: Rect,
  b: Rect
): Point[] {
  const inner = points.slice(1, -1).map(p => ({ x: p.x, y: p.y }));
  if (at.middle) inner.splice(at.index, 0, to);
  else inner[at.index - 1] = to;
  return throughPath('', a, b, inner, false).points;
}

/** The edge whose bends can be dragged: the one selected element, when it
 *  is a drawn edge between two different drawn boxes, not locked and not
 *  a message, in a picture whose positions are the document's. */
export function bendable(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[]
): { edge: DiagramEdge; points: Point[] } | null {
  if (!picture?.editable || selection.length !== 1) return null;
  const found = lookup(doc, selection[0] as Id);
  if (found?.kind !== 'edge') return null;
  const e = found.el;
  if (e.locked || e.hidden || e.variant === 'message' || e.from === e.to)
    return null;
  const path = picture.edge(e.id);
  if (!path || !picture.box(e.from) || !picture.box(e.to)) return null;
  const points = tidy(path.points);
  return points.length >= 2 ? { edge: e, points } : null;
}

interface Drag {
  id: Id;
  at: BendAt;
  routing: Routing;
  /** The runs the ends keep, and which ends stay where they are. */
  slide: SlideEnds;
  /** The route when the drag began, and where the handle was. */
  base: Point[];
  from: Point;
  ends: [Rect | undefined, Rect | undefined];
  edit: LiveEdit;
  snap: Snapper | null;
  origin: Point;
  pending: Point | null;
  last: Point;
  route: Point[];
  label: { w: number; h: number } | undefined;
}

const NO_GUIDES: readonly SnapGuide[] = [];

export const createWaypoints: GestureFactory = ctx => {
  let press: { id: Id; at: BendAt; origin: Point } | null = null;
  let drag: Drag | null = null;
  let dead = false;
  /** Cmd (Ctrl) held: no snapping. */
  let mod = false;
  let guides: readonly SnapGuide[] = NO_GUIDES;
  let handles: readonly BendHandle[] = [];
  let handlesKey = '';

  const doc = (): DiagramDoc => ctx.store.getState().doc;
  /** The edge whose bends are shown: none while the policy keeps things
   *  from moving, since bending an edge moves where it runs. */
  const current = () =>
    ctx.allows('move')
      ? bendable(ctx.picture(), doc(), ctx.store.getState().selection)
      : null;

  function computeHandles(): BendHandle[] {
    const e = current();
    if (!e) return [];
    const label = ctx.picture()?.edge(e.edge.id)?.label;
    return bendHandles(
      e.points,
      edgeRouting(doc(), e.edge),
      ctx.zoom(),
      label ?? undefined,
      e.edge.waypoints
    );
  }

  function start(edit: LiveEdit): Drag | null {
    const picture = ctx.picture();
    const e = current();
    if (!picture || !press || !e || e.edge.id !== press.id) return null;
    const routing = edgeRouting(doc(), e.edge);
    const at = press.at;
    const from = at.middle
      ? (bendHandles(e.points, routing, ctx.zoom()).find(
          m => m.middle && m.index === at.index
        ) ?? middleOf(e.points, at.index, routing))
      : (e.points[at.index] as Point);
    const first = e.points[0] as Point;
    const end = e.points[e.points.length - 1] as Point;
    // Lining up with the edge's own ends is what makes it straight again.
    const still: SnapBox[] = [
      ...stillBoxes(picture, doc(), []),
      { id: `${e.edge.id}\nfrom`, x: first.x, y: first.y, w: 0, h: 0 },
      { id: `${e.edge.id}\nto`, x: end.x, y: end.y, w: 0, h: 0 },
    ];
    return {
      id: e.edge.id,
      at,
      routing,
      slide: {
        runs: [endRuns(e.edge).from, endRuns(e.edge).to],
        hold: [held(e.edge, 'from'), held(e.edge, 'to')],
      },
      base: e.points,
      from: { x: from.x, y: from.y },
      ends: [picture.box(e.edge.from), picture.box(e.edge.to)],
      edit,
      snap: createSnap(still, {
        ...snapOptions(doc()),
        spacing: false,
        zoom: ctx.zoom(),
        view: ctx.view(),
      }),
      origin: press.origin,
      pending: null,
      last: press.origin,
      route: e.points,
      label: picture.measured.sizes.edgeLabels.find(l => l.id === e.edge.id)
        ?.label,
    };
  }

  /** Where the handle goes for the pointer at `p`: snapped (on the axis a
   *  segment slides along, for an orthogonal segment), else in whole
   *  units. */
  function aim(d: Drag, p: Point): Point {
    const dx = p.x - d.origin.x;
    const dy = p.y - d.origin.y;
    const slides =
      d.routing === 'orthogonal' && d.at.middle
        ? across(d.base[d.at.index] as Point, d.base[d.at.index + 1] as Point)
          ? 'y'
          : 'x'
        : null;
    let x = Math.round(d.from.x + dx);
    let y = Math.round(d.from.y + dy);
    let next = NO_GUIDES;
    if (d.snap && !mod) {
      // A segment snaps as a line along it; a bend as a point.
      const a = d.base[d.at.index] as Point;
      const b = d.base[d.at.index + 1] as Point;
      const box =
        slides === 'x'
          ? { x: d.from.x, y: Math.min(a.y, b.y), w: 0, h: Math.abs(b.y - a.y) }
          : slides === 'y'
            ? {
                x: Math.min(a.x, b.x),
                y: d.from.y,
                w: Math.abs(b.x - a.x),
                h: 0,
              }
            : { x: d.from.x, y: d.from.y, w: 0, h: 0 };
      const r = d.snap.move([box], dx, dy, { zoom: ctx.zoom() });
      const kinds = {
        x: slides === 'y' ? null : r.x,
        y: slides === 'x' ? null : r.y,
      };
      if (kinds.x) x = d.from.x + r.dx;
      if (kinds.y) y = d.from.y + r.dy;
      if (r.guides.length > 0) next = shownGuides(r.guides, kinds, p);
    }
    if (slides === 'x') y = d.from.y;
    if (slides === 'y') x = d.from.x;
    if (!sameGuides(next, guides)) {
      guides = next;
      ctx.changed();
    }
    return { x, y };
  }

  /** Whether the `end` of `e` stays where it is on its side through a
   *  slide, since it cannot be given a place there: connecting is off, or
   *  it is on a group or a named port. */
  function held(e: DiagramEdge, end: 'from' | 'to'): boolean {
    if (!ctx.allows('connect')) return true;
    const id = end === 'from' ? e.from : e.to;
    if (lookup(doc(), id)?.kind !== 'node') return true;
    const port = end === 'from' ? e.fromPort : e.toPort;
    return port !== undefined && !isSideName(port);
  }

  function routeFor(d: Drag, to: Point): Point[] {
    const by = { x: to.x - d.from.x, y: to.y - d.from.y };
    if (d.routing === 'orthogonal')
      return dragOrthogonal(d.base, d.at, by, d.ends, d.slide);
    const [a, b] = d.ends;
    if (!a || !b) return d.base;
    return dragPlain(d.base, d.at, to, a, b);
  }

  function apply(d: Drag): void {
    const p = d.pending as Point;
    d.pending = null;
    const route = routeFor(d, aim(d, p));
    if (sameRoute(route, d.route)) return;
    d.route = route;
    const old = ctx.picture()?.edge(d.id);
    const path: EdgePath = { ...old, id: d.id, points: route };
    ctx.drawPaths([labeled(path, d.label)]);
  }

  /** The side and place along it that hold the `end` of a dropped route
   *  where it was slid, or null when the end did not move along its side
   *  or a place there would not draw it where it is shown. */
  function placeOf(
    d: Drag,
    route: readonly Point[],
    end: 'from' | 'to'
  ): { side: Side; at: number } | null {
    const i = end === 'from' ? 0 : 1;
    if (d.routing !== 'orthogonal' || d.slide.hold?.[i]) return null;
    const p = (end === 'from' ? route[0] : route.at(-1)) as Point;
    const was = (end === 'from' ? d.base[0] : d.base.at(-1)) as Point;
    const box = d.ends[i];
    const e = lookup(doc(), d.id);
    if (!box || same(p, was) || e?.kind !== 'edge') return null;
    const place = sidePlace(box, p);
    if (!place) return null;
    const node = lookup(doc(), end === 'from' ? e.el.from : e.el.to);
    if (node?.kind !== 'node') return null;
    // Every drawer puts a fixed end where `fixedEnd` says: only a place
    // that comes out where the drop shows it is kept.
    const drawn = fixedEnd(ctx.shapes, node.el, box, place.side, place.at);
    if (!drawn || Math.hypot(drawn.x - p.x, drawn.y - p.y) > 1) return null;
    return place;
  }

  function finish(d: Drag): void {
    guides = NO_GUIDES;
    const route = tidy(d.route);
    if (sameRoute(route, d.base)) {
      d.edit.cancel();
      return;
    }
    const from = placeOf(d, route, 'from');
    const to = placeOf(d, route, 'to');
    // A route left with no bend whose ends both have their places is held
    // by them; one that cannot be said that way keeps the middle of its
    // segment as a bend, as the router then draws it.
    const waypoints = from && to ? route.slice(1, -1) : heldPoints(route);
    d.edit.run(setWaypoints, {
      id: d.id,
      waypoints: waypoints.length > 0 ? waypoints : null,
    });
    const e = lookup(doc(), d.id);
    for (const [end, place] of [
      ['from', from],
      ['to', to],
    ] as const)
      if (place && e?.kind === 'edge')
        d.edit.run(reconnect, {
          id: d.id,
          end,
          target: end === 'from' ? e.el.from : e.el.to,
          port: place.side,
          at: place.at,
        });
    d.edit.commit();
  }

  function hitAt(at: Point): Target | null {
    const e = current();
    if (!e || drag) return null;
    const zoom = ctx.zoom();
    // The end handles, which move the edge's ends, come first.
    const endReach = HANDLE_HIT / 2 / zoom;
    for (const p of [e.points[0], e.points[e.points.length - 1]])
      if (
        p &&
        Math.abs(at.x - p.x) <= endReach &&
        Math.abs(at.y - p.y) <= endReach
      )
        return null;
    const reach = BEND_HIT / 2 / zoom;
    let best: Target | null = null;
    let far = Number.POSITIVE_INFINITY;
    for (const m of computeHandles()) {
      const dx = Math.abs(at.x - m.x);
      const dy = Math.abs(at.y - m.y);
      if (dx > reach || dy > reach) continue;
      // Bends before middles at the same distance.
      const dist = dx * dx + dy * dy + (m.middle ? 1e-6 : 0);
      if (dist < far) {
        far = dist;
        best = {
          kind: 'bend',
          id: e.edge.id,
          index: m.index,
          middle: m.middle,
        };
      }
    }
    return best;
  }

  function cursorFor(id: Id, at: BendAt): string {
    const e = current();
    if (!at.middle || !e || e.edge.id !== id) return 'move';
    if (edgeRouting(doc(), e.edge) !== 'orthogonal') return 'copy';
    const points = drag ? drag.base : e.points;
    const a = points[at.index];
    const b = points[at.index + 1];
    if (!a || !b) return 'move';
    return across(a, b) ? 'ns-resize' : 'ew-resize';
  }

  return {
    hit: hitAt,
    press(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'bend') return false;
      press = {
        id: t.id,
        at: { index: t.index, middle: t.middle },
        origin: input.at,
      };
      drag = null;
      dead = false;
      mod = input.mod;
      guides = NO_GUIDES;
      return true;
    },
    move(input: PointerInput) {
      if (dead || !press) return;
      if (!drag) {
        const edit = ctx.edit();
        const d = edit ? start(edit) : null;
        if (!d) {
          edit?.cancel();
          dead = true;
          return;
        }
        drag = d;
      }
      mod = input.mod;
      drag.pending = input.at;
      drag.last = input.at;
      ctx.schedule();
    },
    frame() {
      if (drag?.pending) apply(drag);
    },
    end() {
      const d = drag;
      drag = null;
      press = null;
      if (!d || dead) return;
      if (d.pending) apply(d);
      finish(d);
      ctx.changed();
    },
    cancel() {
      const d = drag;
      drag = null;
      press = null;
      dead = true;
      guides = NO_GUIDES;
      d?.edit.cancel();
      ctx.changed();
    },
    doubleClick(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'bend' || t.middle)
        return false;
      const e = current();
      if (!e || e.edge.id !== t.id) return false;
      const waypoints = e.points.slice(1, -1);
      waypoints.splice(t.index - 1, 1);
      ctx.store.run(setWaypoints, {
        id: t.id,
        waypoints: waypoints.length > 0 ? waypoints : null,
      });
      return true;
    },
    key(e, down) {
      if (!drag || (e.key !== 'Meta' && e.key !== 'Control')) return false;
      // Cmd or Ctrl pressed or let go without the pointer moving: snap
      // again from where the pointer is.
      e.preventDefault();
      mod = down;
      drag.pending = drag.last;
      ctx.schedule();
      return true;
    },
    overlay() {
      const next = computeHandles();
      const key = JSON.stringify(next);
      if (key !== handlesKey) {
        handlesKey = key;
        handles = next;
      }
      if (handles.length === 0 && guides.length === 0) return null;
      return {
        ...(handles.length > 0 ? { bends: handles } : {}),
        ...(guides.length > 0 ? { guides } : {}),
      };
    },
    cursor(t) {
      if (drag) return cursorFor(drag.id, drag.at);
      if (t?.kind === 'bend') return cursorFor(t.id, t);
      return null;
    },
  };
};

/**
 * The waypoints that hold a dropped route: its bends, or for a route left
 * with no bend whose ends cannot both be given places on their sides the
 * middle of its one segment, which the router draws the line through with
 * its ends in line.
 */
function heldPoints(route: readonly Point[]): Point[] {
  if (route.length > 2) return route.slice(1, -1);
  const a = route[0];
  const b = route[1];
  if (!a || !b) return [];
  return [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }];
}

const SIDE_NAMES: readonly string[] = ['top', 'right', 'bottom', 'left'];

function isSideName(port: string): boolean {
  return SIDE_NAMES.includes(port);
}

/**
 * The side of `box` that `p` lies on, and how far along it, from 0 at the
 * left end of a top or bottom side and at the top end of a left or right
 * side to 1, rounded to four places; null when `p` is on no side.
 */
export function sidePlace(
  box: Rect,
  p: Point
): { side: Side; at: number } | null {
  const sides: [Side, number][] = [
    ['top', Math.abs(p.y - box.y)],
    ['bottom', Math.abs(p.y - (box.y + box.h))],
    ['left', Math.abs(p.x - box.x)],
    ['right', Math.abs(p.x - (box.x + box.w))],
  ];
  sides.sort((a, b) => a[1] - b[1]);
  const [side, off] = sides[0] as [Side, number];
  if (off > 1) return null;
  const along =
    side === 'top' || side === 'bottom'
      ? (p.x - box.x) / box.w
      : (p.y - box.y) / box.h;
  if (!(along >= 0 && along <= 1)) return null;
  return { side, at: Math.round(along * 10_000) / 10_000 };
}

function sameRoute(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => same(p, b[i] as Point));
}

function sameGuides(a: readonly SnapGuide[], b: readonly SnapGuide[]): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
