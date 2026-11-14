/* Where a fixed end of a line sits on its node: one answer for every
   drawer, so the router, the plain lines, ELK's routes, end clipping, the
   carried lines of a large diagram and the editor's previews all end a
   line at the same point.

   An end is fixed by a named port of the node's shape, which is a point
   the shape gives, or by a side (`fromPort`) with a place along it
   (`fromAt`). The place is a fraction of the side of the node's box: 0 at
   the left end of a top or bottom side and at the top end of a left or
   right side. The end is the first point of the outline met by a line
   through that place square to the side, coming from outside. Where the
   outline there faces more than 45 degrees away from the side (the slope
   near a diamond's corner, the round end of a circle's side, a rounded
   corner), the end goes to the nearest place along the side where it
   faces the side within 45 degrees, so a line never leaves a shape along
   its own outline; where no part of the outline faces the side, to the
   outline's furthest point that way. The stored place is not changed. The
   line leaves square to the side.

   A side with no place is not fixed: the router shares the middle of the
   side among the ends there, and the plain line takes its middle. */

import type { Rect } from '../geometry/types';
import { isSide } from '../model/constants';
import { type EndName, endOf } from '../model/ends';
import type { DiagramEdge, DiagramNode, Id, Point, Side } from '../model/types';
import { ROUTER_DEFAULTS } from '../router/types';
import { flattenPath, type OutlinePolygon } from '../shapes/outline';
import type { ShapeRegistry } from '../shapes/registry';
import { anchorOf } from './ends';

/** Where a fixed end sits, and the side it leaves by. */
export interface EndPoint {
  x: number;
  y: number;
  /** The side the line leaves square to. */
  side: Side;
}

/** The outline of `node` placed at `box`, in canvas units, or undefined
 *  when its shape draws none. */
function outlineAt(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect
): OutlinePolygon[] | undefined {
  let d: string;
  try {
    d = shapes.get(node.shape).outline(box.w, box.h, node);
  } catch {
    return undefined;
  }
  const polys = flattenPath(d);
  if (polys.length === 0) return undefined;
  return polys.map(poly => poly.map(p => ({ x: p.x + box.x, y: p.y + box.y })));
}

/** Across a side: x for top and bottom, y for left and right. */
function across(side: Side): 'x' | 'y' {
  return side === 'top' || side === 'bottom' ? 'x' : 'y';
}

/** What the outline shows from outside a side at one place along it. */
interface Hit {
  point: Point;
  /** Whether the outline there faces the side within 45 degrees. */
  facing: boolean;
}

/**
 * The first point of `polys` met by the line square to `side` at `c`
 * along it, coming from outside, or undefined when the line misses the
 * outline. A corner shared by a part that faces the side and one that does
 * not counts as facing.
 */
function hitAt(
  polys: OutlinePolygon[],
  side: Side,
  c: number
): Hit | undefined {
  const l = across(side);
  const d = l === 'x' ? 'y' : 'x';
  // From outside the top or the left, the least depth is met first.
  const least = side === 'top' || side === 'left';
  let best: number | undefined;
  let facing = false;
  for (const poly of polys)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as Point;
      const b = poly[(i + 1) % poly.length] as Point;
      const lo = Math.min(a[l], b[l]);
      const hi = Math.max(a[l], b[l]);
      if (c < lo || c > hi) continue;
      const dl = b[l] - a[l];
      const dd = b[d] - a[d];
      if (dl === 0 && dd === 0) continue;
      let depth: number;
      if (dl === 0) depth = least ? Math.min(a[d], b[d]) : Math.max(a[d], b[d]);
      else depth = a[d] + (dd * (c - a[l])) / dl;
      const faces = Math.abs(dl) >= Math.abs(dd);
      if (
        best === undefined ||
        (least ? depth < best - 1e-9 : depth > best + 1e-9)
      ) {
        best = depth;
        facing = faces;
      } else if (Math.abs(depth - best) <= 1e-9 && faces) facing = true;
    }
  if (best === undefined) return undefined;
  const point = l === 'x' ? { x: c, y: best } : { x: best, y: c };
  return { point, facing };
}

/**
 * The point at `at` along `side` of `box`, on `outline` when there is one,
 * by the rule this file opens with. `at` is clamped to 0 to 1.
 */
export function placeOnSide(
  box: Rect,
  outline: OutlinePolygon[] | undefined,
  side: Side,
  at: number
): Point {
  const t = Math.min(1, Math.max(0, at));
  const l = across(side);
  const c = l === 'x' ? box.x + t * box.w : box.y + t * box.h;
  const onBox = (v: number): Point => {
    if (side === 'top') return { x: v, y: box.y };
    if (side === 'bottom') return { x: v, y: box.y + box.h };
    if (side === 'left') return { x: box.x, y: v };
    return { x: box.x + box.w, y: v };
  };
  if (!outline || outline.length === 0) return onBox(c);
  const hit = hitAt(outline, side, c);
  if (hit?.facing) return hit.point;
  // The nearest place where the outline faces the side: the nearest point
  // of each part that faces it, where that part is what the side sees.
  const d = l === 'x' ? 'y' : 'x';
  let best: { c: number; point: Point } | undefined;
  for (const poly of outline)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as Point;
      const b = poly[(i + 1) % poly.length] as Point;
      const dl = b[l] - a[l];
      if (dl === 0 || Math.abs(dl) < Math.abs(b[d] - a[d])) continue;
      const v = Math.min(
        Math.max(a[l], b[l]),
        Math.max(Math.min(a[l], b[l]), c)
      );
      if (best && Math.abs(v - c) > Math.abs(best.c - c)) continue;
      if (best && Math.abs(v - c) === Math.abs(best.c - c) && v >= best.c)
        continue;
      const there = hitAt(outline, side, v);
      if (there?.facing) best = { c: v, point: there.point };
    }
  if (best) return best.point;
  // No part faces the side (the right side of a diamond wider than it is
  // tall): the point of the outline furthest out that way, nearest the
  // place.
  const out = side === 'right' || side === 'bottom' ? 1 : -1;
  let far: Point | undefined;
  for (const poly of outline)
    for (const p of poly) {
      if (!far) far = p;
      else {
        const deeper = (p[d] - far[d]) * out;
        if (
          deeper > 1e-9 ||
          (deeper >= -1e-9 && Math.abs(p[l] - c) < Math.abs(far[l] - c))
        )
          far = p;
      }
    }
  return far ? { x: far.x, y: far.y } : (hit?.point ?? onBox(c));
}

/**
 * The first point of `outline` met by the line square to `side` at `c`
 * along it (a coordinate, not a fraction), coming from outside: where an
 * end that is not fixed lands on its side, as the router puts it. On the
 * box when there is no outline or the line misses it.
 */
export function sideHit(
  box: Rect,
  outline: OutlinePolygon[] | undefined,
  side: Side,
  c: number
): Point {
  const hit = outline && outline.length > 0 && hitAt(outline, side, c);
  if (hit) return hit.point;
  if (side === 'top') return { x: c, y: box.y };
  if (side === 'bottom') return { x: c, y: box.y + box.h };
  if (side === 'left') return { x: box.x, y: c };
  return { x: box.x + box.w, y: c };
}

/**
 * Where an end of a line on `node` at `box` is fixed: at the named port
 * `port` of its shape, or at `at` along the side `port` names. Undefined
 * when the end is not fixed: no port, a side with no place, or a name the
 * shape does not define. `outline` is the node's outline at `box` when
 * the caller has it already; absent, it is worked out from the shape.
 */
export function fixedEnd(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  box: Rect,
  port: string | undefined,
  at: number | undefined,
  outline?: OutlinePolygon[]
): EndPoint | undefined {
  if (!node || port === undefined) return undefined;
  if (isSide(port)) {
    if (at === undefined) return undefined;
    const p = placeOnSide(
      box,
      outline ?? outlineAt(shapes, node, box),
      port,
      at
    );
    return { x: p.x, y: p.y, side: port };
  }
  return anchorOf(shapes, node, box, port);
}

/**
 * How one end of a line meets its node, the one reading every drawer
 * takes (the router's input, ELK's routes and the plain lines): `fixed`
 * at the point `fixedEnd` gives, `middle` of a side the document names
 * with no place on it (shared with the other ends there), or `free` for
 * the drawer to choose (no port, a port the shape does not define, or an
 * end that is not on a node).
 */
export type EndSpec =
  | { readonly kind: 'fixed'; readonly point: EndPoint }
  | { readonly kind: 'middle'; readonly side: Side }
  | { readonly kind: 'free' };

/** How end `which` of `edge` meets its node, placed at `box`; see
 *  `EndSpec`. Without a box nothing is fixed. `outline` gives the node's
 *  outline at `box` where the caller keeps it, asked only for an end that
 *  may be fixed. */
export function endSpec(
  edge: DiagramEdge,
  which: EndName,
  shapes: ShapeRegistry,
  nodeById: ReadonlyMap<Id, DiagramNode>,
  box: Rect | undefined,
  outline?: () => OutlinePolygon[] | undefined
): EndSpec {
  const { id, port, at } = endOf(edge, which);
  const node = nodeById.get(id);
  if (!node || port === undefined) return FREE;
  const point = box && fixedEnd(shapes, node, box, port, at, outline?.());
  if (point) return { kind: 'fixed', point };
  return isSide(port) ? { kind: 'middle', side: port } : FREE;
}

const FREE: EndSpec = { kind: 'free' };

/** A place along a side of a node and where it is drawn, with the way
 *  the outline runs there. */
export interface EndPlace extends EndPoint {
  /** How far along the side, from 0 to 1, rounded to four places, as
   *  `fromAt` and `toAt` hold it. */
  at: number;
  /** The way the outline runs at the drawn point, a unit vector pointing
   *  the way the place grows: along the side on a box, along a slanted
   *  edge on a diamond. */
  along: Point;
}

/** The sides `fixedEndNear` tries, in the order that settles a tie: where
 *  a stretch of outline faces two sides exactly (a diamond's edge at 45
 *  degrees, a box's corner), the top or bottom side wins. */
const NEAR_ORDER: readonly Side[] = ['top', 'bottom', 'left', 'right'];

/** The way `polys` runs at `p`, the nearest point of the outline to it,
 *  pointing the way that grows along `side`; null when there is no
 *  outline. */
function wayAt(polys: OutlinePolygon[], side: Side, p: Point): Point | null {
  const l = across(side);
  // Every stretch at the least distance: at a corner (a diamond's tip)
  // both stretches meeting there, whose ways are averaged, so the mark
  // there lies between them.
  let ways: Point[] = [];
  let far = Number.POSITIVE_INFINITY;
  for (const poly of polys)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as Point;
      const b = poly[(i + 1) % poly.length] as Point;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) continue;
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len))
      );
      const d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
      const grows = (l === 'x' ? dx : dy) < 0 ? -1 : 1;
      const way = { x: (grows * dx) / len, y: (grows * dy) / len };
      if (d < far - 1e-6) {
        far = d;
        ways = [way];
      } else if (d <= far + 1e-6) ways.push(way);
    }
  if (ways.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const w of ways) {
    x += w.x;
    y += w.y;
  }
  const len = Math.hypot(x, y);
  return len > 1e-9 ? { x: x / len, y: y / len } : (ways[0] as Point);
}

/**
 * The fixed end of a line on `node` at `box` that is drawn nearest `p`:
 * the side and the place along it that `fixedEnd` draws there, the inverse
 * of the rule this file opens with. For each side the place is the one in
 * line with `p` square to that side (where `placeOnSide` meets the
 * outline coming in from outside), and the side whose place is drawn
 * nearest `p` wins, the top and bottom sides before the left and right on
 * a tie. A stretch of outline that faces a side within 45 degrees is
 * therefore that side's, so a point moved along one slanted edge of a
 * diamond keeps one side and a place that changes with it, and every
 * point of a closed outline faces some side within 45 degrees, so each
 * has a place drawn on it. A side no part of the outline faces (the left
 * and right of a diamond wider than it is tall) has no place of its own:
 * every place on it is drawn at the outline's furthest point that way,
 * which the facing sides reach too. Undefined when the place is drawn
 * further than `reach` from `p`. With `side`, only that side is tried.
 * `at` is rounded to four places here, once.
 */
export function fixedEndNear(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect,
  p: Point,
  reach: number,
  options: { side?: Side; outline?: OutlinePolygon[] } = {}
): EndPlace | undefined {
  const polys = options.outline ?? outlineAt(shapes, node, box);
  let best: { side: Side; at: number; point: Point; d: number } | undefined;
  for (const side of options.side ? [options.side] : NEAR_ORDER) {
    const l = across(side);
    const lo = l === 'x' ? box.x : box.y;
    const len = (l === 'x' ? box.w : box.h) || 1;
    const raw = Math.min(1, Math.max(0, (p[l] - lo) / len));
    const at = Math.round(raw * 10_000) / 10_000;
    const point = placeOnSide(box, polys, side, at);
    const d = Math.hypot(point.x - p.x, point.y - p.y);
    if (!best || d < best.d - 1e-6) best = { side, at, point, d };
  }
  if (!best || best.d > reach) return undefined;
  const out = OUT[best.side];
  const along = (polys && wayAt(polys, best.side, best.point)) ?? {
    x: Math.abs(out.y),
    y: Math.abs(out.x),
  };
  return { ...best.point, side: best.side, at: best.at, along };
}

const OUT: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** The run kept out of the side when a route has to be joined to a new
 *  end: the router's own clearance. */
const JOIN_RUN = ROUTER_DEFAULTS.margin;

/** Drops repeated points and the middle of three in a line. */
function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const prev = out[out.length - 2];
    if (
      last &&
      prev &&
      ((prev.x === last.x && last.x === p.x) ||
        (prev.y === last.y && last.y === p.y))
    )
      out.pop();
    out.push(p);
  }
  return out;
}

/**
 * An orthogonal route drawn for another end, with its end at `start`
 * (else its last) moved onto `end`, leaving square to its side: the end
 * stretch slid across to the point when it already leaves that side, with
 * a jog halfway along a straight route, and otherwise a short run out of
 * the side joined to the route by one corner.
 */
export function moveEndTo(
  points: readonly Point[],
  start: boolean,
  end: EndPoint
): Point[] {
  const pts = (start ? [...points] : [...points].reverse()).map(p => ({
    x: p.x,
    y: p.y,
  }));
  if (pts.length < 2) return start ? pts : pts.reverse();
  const l = across(end.side);
  const d = l === 'x' ? 'y' : 'x';
  const out = OUT[end.side];
  const a = pts[0] as Point;
  const b = pts[1] as Point;
  const ahead = (b[d] - end[d]) * out[d] > 0;
  let route: Point[];
  if (a[l] === b[l] && a[d] !== b[d] && ahead) {
    if (pts.length > 2) {
      pts[0] = { x: end.x, y: end.y };
      pts[1] = l === 'x' ? { x: end.x, y: b.y } : { x: b.x, y: end.y };
      route = pts;
    } else {
      const m = (end[d] + b[d]) / 2;
      const near = l === 'x' ? { x: end.x, y: m } : { x: m, y: end.y };
      const far = l === 'x' ? { x: b.x, y: m } : { x: m, y: b.y };
      route = [{ x: end.x, y: end.y }, near, far, b];
    }
  } else {
    const stub = {
      x: end.x + out.x * JOIN_RUN,
      y: end.y + out.y * JOIN_RUN,
    };
    const corner = l === 'x' ? { x: b.x, y: stub.y } : { x: stub.x, y: b.y };
    route = [{ x: end.x, y: end.y }, stub, corner, ...pts.slice(1)];
  }
  const done = simplify(route);
  return start ? done : done.reverse();
}
