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
// one undo step, unless the route keeps a bend and the end is one the
// router places, which sits in line with that bend; the session routes it
// through them, and Clear bends gives such a line back whole. An end that
// cannot be given a place (connecting is off, it is on a group, or on a
// named port) stays where it was while the drag runs, and the bends take
// the line to where it was dragged. Escape puts the route back. A double
// click on a bend removes it.

import type {
  DiagramDoc,
  DiagramEdge,
  EdgePath,
  HostLayouts,
  Id,
  Point,
  Rect,
  Side,
} from '@drawsmith/core';
import { editingOf, lockedBy } from '@drawsmith/core/document';
import { isSide, lookup, reconnect, setWaypoints } from '@drawsmith/core/edit';
import { endRuns, fixedEndNear, routingOf } from '@drawsmith/core/routing/edit';
import { mirrorSide } from '@drawsmith/core/svg';
import {
  createSnap,
  type SnapBox,
  type SnapGuide,
  type Snapper,
} from '../../snap';
import { labeled, throughPath } from '../carry';
import { DEFAULT_FEEL } from '../feel';
import type { BendHandle } from '../overlay';
import type { Picture } from '../picture';
import { holdsNear } from '../rects';
import { sideOf } from '../sides';
import { guideList, shownGuides, snapOptions, stillBoxes } from './snapping';
import type { GestureFactory, LiveEdit, PointerInput, Target } from './types';

/** A segment shorter than this on screen, in pixels, shows no handle at
 *  its middle. */
const SHORT_SEGMENT = 32;
/** The straight run kept at an end when none is given: what the router
 *  keeps for the largest head at the usual stroke. */
const RUN = 36;
/** How far from a corner of its node an end may slide, in canvas units. */
const INSET = 12;

export type Routing = 'orthogonal' | 'straight' | 'curved';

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
  waypoints: readonly Point[] = [],
  hit: number = DEFAULT_FEEL.bend.hit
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
  const pad = hit / 2 / zoom;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    if (Math.hypot(b.x - a.x, b.y - a.y) * zoom < SHORT_SEGMENT) continue;
    const m = middleOf(points, i, routing);
    let at: Point | null = m;
    if (label && holdsNear(label, m, pad)) {
      at = null;
      for (const t of [0.2, 0.8]) {
        const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        if (!holdsNear(label, q, pad)) {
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
 *  a message, in a picture whose positions are the document's and a
 *  diagram that keeps a line's bends (`editingOf`, asked with what the
 *  host says about layout, `host`), so no handle sets a bend the next move
 *  would drop. */
export function bendable(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[],
  host?: HostLayouts
): { edge: DiagramEdge; points: Point[] } | null {
  if (!picture || selection.length !== 1) return null;
  const found = lookup(doc, selection[0] as Id);
  if (found?.kind !== 'edge') return null;
  if (!editingOf(doc, found.el.id, host).bends) return null;
  const e = found.el;
  if (
    lockedBy(doc, e.id) !== undefined ||
    e.hidden ||
    e.variant === 'message' ||
    e.from === e.to
  )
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
  const guides = guideList();
  let handles: readonly BendHandle[] = [];
  let handlesKey = '';

  const doc = (): DiagramDoc => ctx.store.getState().doc;
  /** The edge whose bends are shown: none while the policy keeps things
   *  from moving, since bending an edge moves where it runs. */
  const current = () =>
    ctx.allows('move')
      ? bendable(
          ctx.picture(),
          doc(),
          ctx.store.getState().selection,
          ctx.store.getState()
        )
      : null;

  function computeHandles(): BendHandle[] {
    const e = ctx.shows('lineHandles') ? current() : null;
    if (!e) return [];
    const label = ctx.picture()?.edge(e.edge.id)?.label;
    return bendHandles(
      e.points,
      routingOf(doc(), e.edge),
      ctx.view.zoom(),
      label ?? undefined,
      e.edge.waypoints,
      ctx.feel().bend.hit
    );
  }

  /** Snapping over the boxes of `picture` and the ends of line `id`
   *  drawn through `points`. */
  function snapping(
    picture: Picture,
    id: Id,
    points: readonly Point[]
  ): Snapper {
    const first = points[0] as Point;
    const end = points[points.length - 1] as Point;
    // Lining up with the edge's own ends is what makes it straight again.
    const still: SnapBox[] = [
      ...stillBoxes(picture, doc(), [], ctx.store.getState()),
      { id: `${id}\nfrom`, x: first.x, y: first.y, w: 0, h: 0 },
      { id: `${id}\nto`, x: end.x, y: end.y, w: 0, h: 0 },
    ];
    return createSnap(still, {
      ...snapOptions(doc()),
      spacing: false,
      zoom: ctx.view.zoom(),
      view: ctx.view.visible(),
    });
  }

  function start(edit: LiveEdit): Drag | null {
    const picture = ctx.picture();
    const e = current();
    if (!picture || !press || !e || e.edge.id !== press.id) return null;
    const routing = routingOf(doc(), e.edge);
    const at = press.at;
    const from = at.middle
      ? (bendHandles(
          e.points,
          routing,
          ctx.view.zoom(),
          undefined,
          undefined,
          ctx.feel().bend.hit
        ).find(m => m.middle && m.index === at.index) ??
        middleOf(e.points, at.index, routing))
      : (e.points[at.index] as Point);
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
      snap: snapping(picture, e.edge.id, e.points),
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
      const r = d.snap.move([box], dx, dy, {
        ...ctx.snapping(),
        // A bend lines up; it matches no gap.
        spacing: false,
        zoom: ctx.view.zoom(),
      });
      const kinds = {
        x: slides === 'y' ? null : r.x,
        y: slides === 'x' ? null : r.y,
      };
      if (kinds.x) x = d.from.x + r.dx;
      if (kinds.y) y = d.from.y + r.dy;
      if (r.guides.length > 0) next = shownGuides(r.guides, kinds);
    }
    if (slides === 'x') y = d.from.y;
    if (slides === 'y') x = d.from.x;
    if (guides.show(next)) ctx.changed();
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
    return port !== undefined && !isSide(port);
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
    ctx.routes.drawPaths([labeled(path, d.label)]);
  }

  /** The side and place along it that hold the `end` of a dropped route
   *  where it was slid: the side its first stretch leaves by, and the
   *  place there in line with the end (`fixedEndNear`), drawn on the
   *  outline square to the side; null when the end did not move. */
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
    const next = (end === 'from' ? route[1] : route.at(-2)) as Point;
    // The side its first stretch leaves by; none for a stretch of no
    // length.
    const way = { x: next.x - p.x, y: next.y - p.y };
    const side = way.x === 0 && way.y === 0 ? null : sideOf(way);
    const node = lookup(doc(), end === 'from' ? e.el.from : e.el.to);
    if (!side || node?.kind !== 'node') return null;
    // The place on that side in line with the slid end, where every
    // drawer will draw it: on the outline square to the side. A turned
    // node's sides are its own: the own side and place drawn nearest the
    // end.
    const turned = ctx.picture()?.node(node.el.id);
    if (turned?.angle) {
      const near = fixedEndNear(ctx.shapes, node.el, turned, p, Infinity);
      return near ? { side: near.side, at: near.at } : null;
    }
    // On a mirrored node the side drawn is the content's other side.
    const own = turned ? mirrorSide(side, turned) : side;
    const place = fixedEndNear(
      ctx.shapes,
      node.el,
      turned ?? box,
      p,
      Infinity,
      {
        side: own,
      }
    );
    return place ? { side: own, at: place.at } : null;
  }

  /** Whether the `end` of line `id`, slid along its side, is held where
   *  it was slid by the nearest bend of the route: an end with no side of
   *  its own, which the router sets in line with that bend, on a node that
   *  is neither turned nor a fork or join bar (whose ends are spread along
   *  the side whatever the bends say). */
  function bendHolds(id: Id, end: 'from' | 'to'): boolean {
    const e = lookup(doc(), id);
    if (e?.kind !== 'edge') return false;
    if ((end === 'from' ? e.el.fromPort : e.el.toPort) !== undefined)
      return false;
    const node = lookup(doc(), end === 'from' ? e.el.from : e.el.to);
    if (node?.kind !== 'node' || node.el.shape === 'bar') return false;
    return !ctx.picture()?.node(node.el.id)?.angle;
  }

  function finish(d: Drag): void {
    guides.show(NO_GUIDES);
    const route = tidy(d.route);
    if (sameRoute(route, d.base)) {
      d.edit.cancel();
      return;
    }
    let from = placeOf(d, route, 'from');
    let to = placeOf(d, route, 'to');
    // A route left with no bend whose ends both have their places is held
    // by them; one that cannot be said that way keeps the middle of its
    // segment as a bend, as the router then draws it.
    const waypoints = from && to ? route.slice(1, -1) : heldPoints(route);
    // An end the router places sits in line with its nearest bend, so a
    // bend that stays holds it where it was slid: it is given no place,
    // and Clear bends gives the line back whole.
    if (waypoints.length > 0) {
      if (from && bendHolds(d.id, 'from')) from = null;
      if (to && bendHolds(d.id, 'to')) to = null;
    }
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
    if (!e || drag || !ctx.shows('lineHandles')) return null;
    const zoom = ctx.view.zoom();
    // The end handles, which move the edge's ends, come first.
    const endReach = ctx.feel().connect.hit / 2 / zoom;
    for (const p of [e.points[0], e.points[e.points.length - 1]])
      if (
        p &&
        Math.abs(at.x - p.x) <= endReach &&
        Math.abs(at.y - p.y) <= endReach
      )
        return null;
    const reach = ctx.feel().bend.hit / 2 / zoom;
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
    if (!at.middle || !e || e.edge.id !== id) return ctx.feel().cursors.move;
    if (routingOf(doc(), e.edge) !== 'orthogonal')
      return ctx.feel().cursors.addBend;
    const points = drag ? drag.base : e.points;
    const a = points[at.index];
    const b = points[at.index + 1];
    if (!a || !b) return ctx.feel().cursors.move;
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
      guides.show(NO_GUIDES);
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
      guides.show(NO_GUIDES);
      d?.edit.cancel();
      ctx.changed();
    },
    shown() {
      // A new picture, drawn with text that arrived meanwhile: snap to the
      // boxes it holds.
      const d = drag;
      const picture = ctx.picture();
      if (d && picture) d.snap = snapping(picture, d.id, d.base);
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
      if (handles.length === 0 && guides.shown.length === 0) return null;
      return {
        ...(handles.length > 0 ? { bends: handles } : {}),
        ...(guides.shown.length > 0 ? { guides: guides.shown } : {}),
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

function sameRoute(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => same(p, b[i] as Point));
}
