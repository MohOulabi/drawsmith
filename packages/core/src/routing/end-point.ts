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
   side among the ends there, and the plain line takes its middle.

   On a turned node, sides, places and ports are the node's own: `top` is
   the side that was on top before turning. The point is worked out on the
   box before turning and turned with it, and the side the line leaves by
   is the page side its own side now faces (`facingSide`), unless the
   line would leave through the node's own outline that way: then it is
   the clear page side nearest the outline's outward direction there. A
   side with no place is given one: the ends on it are spread along it as
   ends on a bar are, each fixed at its point.

   On a flipped node, sides, places and ports are the content's own too:
   a flip across draws `left` on the box's right and a place along the
   top at its mirror, `1 - at`. The end is first written as the side and
   place of the box it is drawn at (`boxEnd`), and then placed by the
   same rules as on a node that is not flipped, so a flipped rectangle
   that is not turned shares sides, middles and buses exactly as before;
   only a node that is also turned takes the turned path. */

import {
  facingSide,
  isTurned,
  type Rotated,
  toOwn,
  toPage,
  turnedWay,
} from '../geometry/angle';
import {
  type Flips,
  flipFields,
  isFlipped,
  mirrorAt,
  mirrorSide,
} from '../geometry/flip';
import type { Rect } from '../geometry/types';
import { isSide } from '../model/constants';
import { ENDS, type EndName, endOf } from '../model/ends';
import type {
  DiagramEdge,
  DiagramNode,
  Direction,
  Id,
  Point,
  Side,
} from '../model/types';
import { ROUTER_DEFAULTS } from '../router/types';
import {
  insideOutline,
  lineCrossings,
  type OutlinePolygon,
} from '../shapes/outline';
import { placedOutline } from '../shapes/placed';
import { isBar, longSides } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import { anchorOf } from './ends';

/** Where a fixed end sits, and the side it leaves by. */
export interface EndPoint {
  x: number;
  y: number;
  /** The side the line leaves square to. */
  side: Side;
}

/** The outline of `node` placed at `box`, in canvas units, turned as the
 *  box is, or undefined when its shape draws none. */
function outlineAt(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rotated
): OutlinePolygon[] | undefined {
  let polys: OutlinePolygon[];
  try {
    polys = placedOutline(shapes.get(node.shape), node, box);
  } catch {
    return undefined;
  }
  return polys.length === 0 ? undefined : polys;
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
  box: Rotated & Flips,
  port: string | undefined,
  at: number | undefined,
  outline?: OutlinePolygon[]
): EndPoint | undefined {
  if (!node || port === undefined) return undefined;
  const own = boxEnd(box, port, at);
  if (isTurned(box)) return turnedEnd(shapes, node, box, own.port, own.at);
  if (isSide(own.port)) {
    if (own.at === undefined) return undefined;
    const p = placeOnSide(
      box,
      outline ?? outlineAt(shapes, node, box),
      own.port,
      own.at
    );
    return { x: p.x, y: p.y, side: own.port };
  }
  return anchorOf(shapes, node, box, port);
}

/**
 * A side and place of a node's content (`port`, `at` as a line holds
 * them) as the side and place of the box they are drawn at on a node
 * mirrored as `box` says: a side swapped and its place reversed across
 * the mirror. A named port is kept: `anchorOf` mirrors its point and its
 * direction. The same as given on a node that is not mirrored.
 * @internal
 */
export function boxEnd<T extends string | undefined>(
  box: Flips,
  port: T,
  at: number | undefined
): { port: T; at: number | undefined } {
  if (!isFlipped(box) || !isSide(port)) return { port, at };
  return {
    port: mirrorSide(port, box) as T,
    at: at === undefined ? undefined : mirrorAt(port, at, box),
  };
}

/* The box before turning, with no angle and with its flips. */
function ownFrame(box: Rotated & Flips): Rect & Flips {
  return { x: box.x, y: box.y, w: box.w, h: box.h, ...flipFields(box) };
}

/* `fixedEnd` on a turned box: the point worked out on the box before
   turning, by the same rule, then turned with it, leaving by the page side
   `leavingSide` gives. The only place an own side becomes a page side. */
function turnedEnd(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rotated & Flips,
  port: string,
  at: number | undefined
): EndPoint | undefined {
  const own = ownFrame(box);
  let flat: EndPoint | undefined;
  if (isSide(port)) {
    if (at === undefined) return undefined;
    const p = placeOnSide(own, outlineAt(shapes, node, own), port, at);
    flat = { x: p.x, y: p.y, side: port };
  } else flat = anchorOf(shapes, node, own, port);
  if (!flat) return undefined;
  const p = toPage(box, flat);
  const side = leavingSide(
    outlineAt(shapes, node, box),
    p,
    facingSide(flat.side, box.angle)
  );
  return { x: p.x, y: p.y, side };
}

/** How far out from a point on an outline a line is looked along, to tell
 *  whether it leaves clear. */
const CLEAR_STEP = 0.5;

/* Whether a line leaving `p`, a point on `polys`, towards `side` keeps
   out of them: it does not go inside, and meets them nowhere further on. */
function leavesClear(polys: OutlinePolygon[], p: Point, side: Side): boolean {
  const d = OUT[side];
  if (
    insideOutline(polys, {
      x: p.x + d.x * CLEAR_STEP,
      y: p.y + d.y * CLEAR_STEP,
    })
  )
    return false;
  return lineCrossings(polys, p, d).every(t => t <= CLEAR_STEP);
}

/* The outward direction of `polys` at `p`, a point on them: square to the
   nearest stretch, pointing out; null where there is no stretch. */
function outwardAt(polys: OutlinePolygon[], p: Point): Point | null {
  let best: Point | null = null;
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
      if (d < far - 1e-9) {
        far = d;
        best = { x: dy / len, y: -dx / len };
      }
    }
  if (!best) return null;
  const probe = { x: p.x + best.x * CLEAR_STEP, y: p.y + best.y * CLEAR_STEP };
  return insideOutline(polys, probe) ? { x: -best.x, y: -best.y } : best;
}

/* The page side a line leaves a turned node by at `p`, on its outline
   `polys`: `facing`, the page side its own side faces, unless a line that
   way would go through the node's own outline; then the clear page side
   nearest the outline's outward direction at the point, never simply the
   next one round. `facing` when none is clear. */
function leavingSide(
  polys: OutlinePolygon[] | undefined,
  p: Point,
  facing: Side
): Side {
  if (!polys || leavesClear(polys, p, facing)) return facing;
  const n = outwardAt(polys, p);
  if (!n) return facing;
  const order = NEAR_ORDER.filter(s => s !== facing)
    .map(s => ({ s, d: OUT[s].x * n.x + OUT[s].y * n.y }))
    .sort((a, b) => b.d - a.d);
  for (const { s } of order) if (leavesClear(polys, p, s)) return s;
  return facing;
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

/** How end `which` of `edge` meets its node, placed at `box` (a turned
 *  node's box before turning, with its angle); see `EndSpec`. Without a
 *  box nothing is fixed. `outline` gives the node's outline at `box` where
 *  the caller keeps it, asked only for an end that may be fixed. `bars`
 *  gives where the ends on bars and on turned nodes sit (`barEnds`,
 *  `turnedEnds`): an end listed there is fixed at its place. Without it,
 *  an end on a bar that names a side wishes the middle of the long side
 *  `barSide` gives for `direction`, the document's, and an end on a turned
 *  node that names a side with no place is fixed at its middle. */
export function endSpec(
  edge: DiagramEdge,
  which: EndName,
  shapes: ShapeRegistry,
  nodeById: ReadonlyMap<Id, DiagramNode>,
  box: (Rotated & Flips) | undefined,
  outline?: () => OutlinePolygon[] | undefined,
  bars?: BarEnds,
  direction?: Direction
): EndSpec {
  const { id, port, at } = endOf(edge, which);
  const node = nodeById.get(id);
  if (!node) return FREE;
  const placed = box && bars?.get(edge.id)?.[which];
  if (placed) return { kind: 'fixed', point: placed };
  if (box && isBar(node)) {
    if (port === undefined) return FREE;
    const long = longSides(box);
    if (at !== undefined && long.includes(port as Side)) {
      const p = placeOnSide(box, outline?.(), port as Side, at);
      return { kind: 'fixed', point: { x: p.x, y: p.y, side: port as Side } };
    }
    return { kind: 'middle', side: barSide(box, port, at, which, direction) };
  }
  if (port === undefined) return FREE;
  // A turned node's side with no place is held at its own middle, which
  // turns with it, unless `bars` spread it.
  const place = at ?? (box && isTurned(box) && isSide(port) ? 0.5 : undefined);
  const point = box && fixedEnd(shapes, node, box, port, place, outline?.());
  if (point) return { kind: 'fixed', point };
  return isSide(port)
    ? { kind: 'middle', side: box ? mirrorSide(port, box) : port }
    : FREE;
}

/**
 * Where the ends of `edges` on turned nodes that name a side or a port
 * sit, by edge id: each fixed, so it turns with its node. A side with a
 * place, or a named port, is where `fixedEnd` puts it. The ends on one
 * side with no place are spread along the node's own side as `barEnds`
 * spreads ends on a bar, the nth of k at n / (k + 1) of its length, in
 * the order of the centres of their other ends along it, the ends of one
 * bus (`buses`) counted once and given one point. `boxes` holds the boxes
 * routing reads (a turned node's bounds) and `own` each node's box before
 * turning, with its angle. Empty when no node is turned.
 */
export function turnedEnds(
  edges: readonly DiagramEdge[],
  boxes: ReadonlyMap<Id, Rect>,
  own: ReadonlyMap<Id, Rotated & Flips>,
  nodeById: ReadonlyMap<Id, DiagramNode>,
  shapes: ShapeRegistry,
  buses?: ReadonlyMap<Id, { from?: string; to?: string }>
): BarEnds {
  const out = new Map<Id, { from?: EndPoint; to?: EndPoint }>();
  const put = (edge: Id, end: EndName, p: EndPoint): void => {
    const was = out.get(edge) ?? {};
    was[end] = p;
    out.set(edge, was);
  };
  interface One {
    edge: Id;
    end: EndName;
    far: number;
    order: number;
    bus: string | undefined;
  }
  const sides = new Map<string, { id: Id; side: Side; ends: One[] }>();
  let order = 0;
  for (const e of edges)
    for (const end of ENDS) {
      const { id, port, at } = endOf(e, end);
      const node = nodeById.get(id);
      const box = own.get(id);
      if (!node || !box || port === undefined || !isTurned(box) || isBar(node))
        continue;
      if (!isSide(port) || at !== undefined) {
        const p = fixedEnd(shapes, node, box, port, at);
        if (p) put(e.id, end, p);
        continue;
      }
      const other = boxes.get(endOf(e, end === 'from' ? 'to' : 'from').id);
      const centre = other
        ? { x: other.x + other.w / 2, y: other.y + other.h / 2 }
        : { x: box.x + box.w / 2, y: box.y + box.h / 2 };
      const far = toOwn(box, centre)[across(port)];
      // Ends on one side of the content are on one side of the box.
      const key = `${id}\n${mirrorSide(port, box)}`;
      const one: One = {
        edge: e.id,
        end,
        far,
        order: order++,
        bus: buses?.get(e.id)?.[end],
      };
      const list = sides.get(key);
      if (list) list.ends.push(one);
      else sides.set(key, { id, side: port, ends: [one] });
    }
  for (const { id, side, ends } of sides.values()) {
    const box = own.get(id) as Rotated & Flips;
    const node = nodeById.get(id) as DiagramNode;
    // The ends of one bus are one place, at the mean of their far ends.
    const rows: One[][] = [];
    const byBus = new Map<string, One[]>();
    for (const x of ends) {
      const row = x.bus === undefined ? undefined : byBus.get(x.bus);
      if (row) row.push(x);
      else {
        const fresh = [x];
        if (x.bus !== undefined) byBus.set(x.bus, fresh);
        rows.push(fresh);
      }
    }
    const farOf = (row: One[]): number => {
      let sum = 0;
      for (const x of row) sum += x.far;
      return sum / row.length;
    };
    rows.sort(
      (a, b) => farOf(a) - farOf(b) || (a[0] as One).order - (b[0] as One).order
    );
    rows.forEach((row, n) => {
      // The nth place along the box's side, written as the content's own,
      // which `fixedEnd` mirrors back.
      const place = mirrorAt(side, (n + 1) / (rows.length + 1), box);
      const p = fixedEnd(shapes, node, box, side, place);
      if (p) for (const x of row) put(x.edge, x.end, p);
    });
  }
  return out;
}

const FREE: EndSpec = { kind: 'free' };

/* A fork or join bar takes lines only along its two long sides, whichever
   way it lies, and the lines on one side are spread evenly along it, so
   that none meets the bar at its end and none sits on top of another. */

/**
 * The long side of a bar at `box` that end `which` of a line, naming
 * `port` at `at` along it, is drawn on. A long side named is kept. A short
 * side with a place off its middle is moved to the nearer long side. Any
 * other end follows the flow, as a fork or join is drawn: a line comes in
 * on the side the flow comes from and leaves by the side it goes to, so
 * in a diagram drawn top to bottom (`direction`, absent `TB`) or left to
 * right, a line's `to` end is on the top or left side and its `from` end on
 * the bottom or right side, and the other way round in one drawn bottom
 * to top or right to left.
 */
export function barSide(
  box: Rect,
  port: string | undefined,
  at: number | undefined,
  which: EndName,
  direction: Direction | undefined
): Side {
  const [first, second] = longSides(box);
  if (port === first || port === second) return port;
  if (isSide(port) && at !== undefined && at !== 0.5)
    return at < 0.5 ? first : second;
  const backwards = direction === 'BT' || direction === 'RL';
  return (which === 'to') !== backwards ? first : second;
}

/** Where the ends on bars sit, by edge id: each at its place along its
 *  long side. */
export type BarEnds = ReadonlyMap<Id, { from?: EndPoint; to?: EndPoint }>;

/**
 * Where the ends of `edges` on bars sit. Each end on a bar goes to the long
 * side `barSide` gives for `direction`, the document's, and the ends on
 * one long side are spread evenly along it, the nth of k at n / (k + 1) of
 * its length, in the order of the centres of their other ends along it,
 * so that lines to the bar cross as little as they can. An end the document gives a place on a long side
 * keeps it and is not listed; the others are spread round nothing but each
 * other. A line from a bar to itself and an end whose other end has no box
 * are not listed. `outlineOf` gives a bar's outline at its box.
 */
export function barEnds(
  edges: readonly DiagramEdge[],
  boxes: ReadonlyMap<Id, Rect>,
  nodeById: ReadonlyMap<Id, DiagramNode>,
  outlineOf: (id: Id, box: Rect) => OutlinePolygon[] | undefined,
  direction: Direction | undefined
): BarEnds {
  const out = new Map<Id, { from?: EndPoint; to?: EndPoint }>();
  interface One {
    edge: Id;
    end: EndName;
    far: number;
    order: number;
  }
  const sides = new Map<string, { id: Id; side: Side; ends: One[] }>();
  let order = 0;
  for (const e of edges) {
    if (e.from === e.to) continue;
    for (const end of ENDS) {
      const { id, port, at } = endOf(e, end);
      const node = nodeById.get(id);
      const box = boxes.get(id);
      if (!node || !box || !isBar(node)) continue;
      const other = boxes.get(endOf(e, end === 'from' ? 'to' : 'from').id);
      if (!other) continue;
      const long = longSides(box);
      if (at !== undefined && long.includes(port as Side)) continue;
      const far = { x: other.x + other.w / 2, y: other.y + other.h / 2 };
      const side = barSide(box, port, at, end, direction);
      const key = `${id}\n${side}`;
      const one: One = {
        edge: e.id,
        end,
        far: side === 'top' || side === 'bottom' ? far.x : far.y,
        order: order++,
      };
      const list = sides.get(key);
      if (list) list.ends.push(one);
      else sides.set(key, { id, side, ends: [one] });
    }
  }
  for (const { id, side, ends } of sides.values()) {
    const box = boxes.get(id) as Rect;
    const outline = outlineOf(id, box);
    ends.sort((a, b) => a.far - b.far || a.order - b.order);
    ends.forEach((x, n) => {
      const p = placeOnSide(box, outline, side, (n + 1) / (ends.length + 1));
      const was = out.get(x.edge) ?? {};
      was[x.end] = { x: p.x, y: p.y, side };
      out.set(x.edge, was);
    });
  }
  return out;
}

/** Whether any of `edges` ends on a bar, so that `barEnds` has work. */
export function anyBarEnd(
  edges: readonly DiagramEdge[],
  nodeById: ReadonlyMap<Id, DiagramNode>
): boolean {
  for (const e of edges)
    for (const end of ENDS) {
      const node = nodeById.get(endOf(e, end).id);
      if (node && isBar(node)) return true;
    }
  return false;
}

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
 * further than `reach` from `p`. With `side`, only that side is tried; on
 * a bar without it, only its two long sides.
 * `at` is rounded to four places here, once.
 */
export function fixedEndNear(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rotated & Flips,
  p: Point,
  reach: number,
  options: { side?: Side; outline?: OutlinePolygon[] } = {}
): EndPlace | undefined {
  if (!isFlipped(box)) return nearOnBox(shapes, node, box, p, reach, options);
  // Worked out on the box as drawn, then written back as the content's
  // own side and place, as the document holds them.
  const near = nearOnBox(shapes, node, box, p, reach, {
    ...options,
    ...(options.side && { side: mirrorSide(options.side, box) }),
  });
  if (!near) return undefined;
  const reversed = mirrorAt(near.side, 0, box) === 1;
  return {
    ...near,
    side: mirrorSide(near.side, box),
    at: Math.round(mirrorAt(near.side, near.at, box) * 10_000) / 10_000,
    along: reversed ? { x: -near.along.x, y: -near.along.y } : near.along,
  };
}

/* `fixedEndNear` with the side and place of the box as drawn: the same
   as the content's own on a node that is not mirrored. */
function nearOnBox(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rotated & Flips,
  p: Point,
  reach: number,
  options: { side?: Side; outline?: OutlinePolygon[] }
): EndPlace | undefined {
  if (isTurned(box)) {
    // On the box before turning, with the pointer taken into its frame;
    // the side and place stay the node's own, as the document holds them.
    const flat = nearOnBox(
      shapes,
      node,
      ownFrame(box),
      toOwn(box, p),
      reach,
      options.side ? { side: options.side } : {}
    );
    if (!flat) return undefined;
    const q = toPage(box, flat);
    return { ...flat, x: q.x, y: q.y, along: turnedWay(box, flat.along) };
  }
  const polys = options.outline ?? outlineAt(shapes, node, box);
  let best: { side: Side; at: number; point: Point; d: number } | undefined;
  // A bar takes lines only along its long sides.
  const sides = options.side
    ? [options.side]
    : isBar(node)
      ? longSides(box)
      : NEAR_ORDER;
  for (const side of sides) {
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
