/* Which of a line's bends a person set still hold after one of its ends
   moved on its own.

   Bends are places on the canvas, not places relative to the ends, so a
   node moved past its line's nearest bend leaves the line running out to
   that bend and back. Starting at the moved end and going inward, a bend is
   dropped while it lies inside the moved box (with the router's clearance
   round it), or while the line through it now turns back on itself where
   it did not before: on an axis along which the line went on in one
   direction beyond the bend, the moved box now lies beyond the bend in
   that direction, or the end's set side now faces away from it. The first
   bend that is neither stops it. The rule reads boxes and points only, so
   a key, a field, Tidy up and a drag all give the same answer without a
   route in hand. */

import { isSide } from '../model/constants';
import { endOf } from '../model/ends';
import type { DiagramEdge, Id, Point, Side } from '../model/types';
import { ROUTER_DEFAULTS } from '../router/types';
import { center, strictlyInside } from './rect';
import type { Rect } from './types';

/** Room kept round a moved box, in canvas units: the router's clearance
 *  round a node, inside which a bend could not be reached. */
export const BEND_CLEARANCE: number = ROUTER_DEFAULTS.margin;

/** One end of a line that moved without the other, as `prunedBends`
 *  reads it. */
export interface MovedEnd {
  /** The end's box before the move. */
  was: Rect;
  /** The end's box after it. */
  now: Rect;
  /** The side the end is held to, when one is set (`fromPort` naming a
   *  side). Absent: the router chooses. */
  side?: Side | undefined;
}

/** How far `p` lies outside `r` along an axis: negative before it,
 *  positive past it, 0 beside it. */
function gap(r: Rect, p: Point, k: 'x' | 'y'): number {
  const lo = k === 'x' ? r.x : r.y;
  const hi = lo + (k === 'x' ? r.w : r.h);
  if (p[k] < lo) return p[k] - lo;
  if (p[k] > hi) return p[k] - hi;
  return 0;
}

/** How far `p` lies out from `side` of `r`, square to it: positive in
 *  front of it, negative behind. */
function ahead(r: Rect, p: Point, side: Side): number {
  if (side === 'top') return r.y - p.y;
  if (side === 'bottom') return p.y - (r.y + r.h);
  if (side === 'left') return r.x - p.x;
  return p.x - (r.x + r.w);
}

/** Which way the line goes on along `k` after `w`: the sign of the first
 *  point of `rest` off `w`'s line, 0 when none is. */
function onward(w: Point, rest: readonly Point[], k: 'x' | 'y'): number {
  for (const p of rest) {
    const d = p[k] - w[k];
    if (Math.abs(d) >= 0.5) return Math.sign(d);
  }
  return 0;
}

/** Whether the line from the end in `box` through `w` and on through
 *  `rest` turns back on itself at `w`. */
function turnsBack(
  box: Rect,
  w: Point,
  rest: readonly Point[],
  side: Side | undefined
): boolean {
  if (side !== undefined && ahead(box, w, side) < 0) return true;
  for (const k of ['x', 'y'] as const)
    if (gap(box, w, k) * onward(w, rest, k) < 0) return true;
  return false;
}

/**
 * How many of `bends`, counted from the moved end (so `bends[0]` is the
 * nearest to it), are dropped after that end moved from `end.was` to
 * `end.now`. `far` is where the line goes after the last bend: the middle
 * of the other end's box. A bend that turned back before the move (a
 * shape the person drew) is kept; one some other box now covers is kept
 * too, since nothing done to this line put it there.
 */
export function prunedBends(
  bends: readonly Point[],
  end: MovedEnd,
  far: Point,
  clearance: number = BEND_CLEARANCE
): number {
  let n = 0;
  while (n < bends.length) {
    const w = bends[n] as Point;
    const rest = [...bends.slice(n + 1), far];
    const dropped =
      strictlyInside(end.now, w, clearance) ||
      (turnsBack(end.now, w, rest, end.side) &&
        !turnsBack(end.was, w, rest, end.side));
    if (!dropped) break;
    n++;
  }
  return n;
}

/** Where a moved node or group was and is. */
export interface MovedBox {
  /** The box before. */
  was: Rect;
  /** The box after. */
  now: Rect;
}

/** Whether two boxes moved by the same offset and kept their sizes, so a
 *  line between them is carried whole. */
export function sameChange(a: MovedBox, b: MovedBox): boolean {
  return (
    a.now.x - a.was.x === b.now.x - b.was.x &&
    a.now.y - a.was.y === b.now.y - b.was.y &&
    a.now.w === a.was.w &&
    a.now.h === a.was.h &&
    b.now.w === b.was.w &&
    b.now.h === b.was.h
  );
}

/** The end of `e` at `end` as the rule reads it. */
function movedEnd(
  e: DiagramEdge,
  end: 'from' | 'to',
  change: MovedBox
): MovedEnd {
  const { port } = endOf(e, end);
  return { ...change, side: isSide(port) ? port : undefined };
}

/** The bends `e` keeps when its ends' boxes change as `moved` says
 *  (an end not in it stays). Unchanged when nothing is dropped. */
export function keptBends(
  e: DiagramEdge,
  moved: ReadonlyMap<Id, MovedBox>,
  boxAt: (id: Id) => Rect | undefined
): readonly Point[] | undefined {
  const wps = e.waypoints;
  if (!wps || wps.length === 0) return wps;
  const a = moved.get(e.from);
  const b = moved.get(e.to);
  if (!a && !b) return wps;
  if (a && b && sameChange(a, b)) return wps;
  const farA = a?.now ?? boxAt(e.from);
  const farB = b?.now ?? boxAt(e.to);
  // Without a box for the other end there is nothing to judge by.
  if (!farA || !farB) return wps;
  const head = a ? prunedBends(wps, movedEnd(e, 'from', a), center(farB)) : 0;
  const rest = wps.slice(head);
  const tail = b
    ? prunedBends(rest.slice().reverse(), movedEnd(e, 'to', b), center(farA))
    : 0;
  if (head === 0 && tail === 0) return wps;
  return rest.slice(0, rest.length - tail);
}

/** What writing `next` as the bends of `e` changes: the points to write
 *  (plain copies), null to take every bend off, or undefined when the
 *  bends stay as they are. Every command, layout and the session turn
 *  kept bends into a change through this. */
export function bendsAfter(
  e: DiagramEdge,
  next: readonly Point[] | undefined
): Point[] | null | undefined {
  const was = e.waypoints;
  if (next === was) return undefined;
  if (!next || next.length === 0)
    return was && was.length > 0 ? null : undefined;
  if (
    was &&
    was.length === next.length &&
    was.every((p, i) => p.x === next[i]?.x && p.y === next[i]?.y)
  )
    return undefined;
  return next.map(p => ({ x: p.x, y: p.y }));
}
