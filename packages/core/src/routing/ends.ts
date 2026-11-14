/* What each end of an edge asks for: the side or named port it attaches
   at, and the straight run it needs for its arrowhead.

   The scene draws an arrowhead at a stroke of 1.6 at its catalogue size,
   growing with the square root of a thicker stroke, and rounds each
   corner with a radius of 8. The last run into a node must hold a corner
   and the whole head, or the head sits on a stretch shorter than itself
   and the corner shows through it. */

import type { Rect } from '../geometry/types';
import {
  type ArrowHead,
  type DiagramEdge,
  type DiagramNode,
  SIDES,
  type Side,
} from '../model';
import { headHalfWidth, headLength, headOutline } from '../shapes/heads';
import { resolvePort, shapePorts } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';

/** The stroke the scene draws edges with when the edge names none. */
export const DEFAULT_STROKE = 1.6;
/** The radius the scene rounds an orthogonal edge's corners with. */
export const CORNER_RADIUS = 8;
/** Air between the head and the corner before it. */
const AIR = 4;
/** No end keeps a shorter run than this. */
const MIN_RUN = 20;

/** The heads an edge draws at its two ends, as the scene picks them. */
export function headsOf(edge: DiagramEdge): { from: ArrowHead; to: ArrowHead } {
  const message = edge.variant === 'message';
  const type = edge.messageType ?? 'sync';
  return {
    from: edge.fromHead ?? 'none',
    to: edge.toHead ?? (message && type !== 'sync' ? 'open' : 'solid'),
  };
}

/** The straight run an end with `head` keeps on a line of `stroke`: a
 *  corner, the head and a little air. Undefined for an end with no head,
 *  which needs no more than the router's own clearance. */
export function headRun(head: ArrowHead, stroke: number): number | undefined {
  if (head === 'none') return undefined;
  const scale = Math.max(1, Math.sqrt(stroke / DEFAULT_STROKE));
  return Math.max(
    MIN_RUN,
    Math.ceil(CORNER_RADIUS + headLength(head) * scale + AIR)
  );
}

/** The run kept at an end with no head: a corner and a little air, the
 *  same as the router's own clearance. */
export const BARE_RUN = 12;

/** The straight run the router keeps at each end of `edge`: its head's run
 *  at the edge's stroke, or the router's clearance at an end with no head.
 *  A bend or segment dragged by hand never leaves an end a shorter one. */
export function endRuns(edge: DiagramEdge): { from: number; to: number } {
  const heads = headsOf(edge);
  const stroke = edge.style?.strokeWidth ?? DEFAULT_STROKE;
  return {
    from: headRun(heads.from, stroke) ?? BARE_RUN,
    to: headRun(heads.to, stroke) ?? BARE_RUN,
  };
}

/** How wide what an end with `head` draws is, across a line of `stroke`:
 *  the head at the scale it grows to on that line, with its outline.
 *  Undefined for an end with no head, which draws only the line. */
export function headWidth(head: ArrowHead, stroke: number): number | undefined {
  if (head === 'none') return undefined;
  const scale = Math.max(1, Math.sqrt(stroke / DEFAULT_STROKE));
  return 2 * headHalfWidth(head) * scale + headOutline(stroke);
}

/**
 * The side a port name stands for on `node`: the side itself, or the side
 * a named port of its shape faces (its direction, else the nearest side).
 * Undefined when the shape has no such port.
 */
export function portSide(
  shapes: ShapeRegistry,
  node: DiagramNode,
  port: string | undefined
): Side | undefined {
  if (port === undefined) return undefined;
  if ((SIDES as readonly string[]).includes(port)) return port as Side;
  const p = shapePorts(shapes.get(node.shape), node).find(q => q.name === port);
  if (!p) return undefined;
  if (p.dir) return p.dir;
  const d: [Side, number][] = [
    ['top', p.y],
    ['right', 1 - p.x],
    ['bottom', 1 - p.y],
    ['left', p.x],
  ];
  let best = d[0] as [Side, number];
  for (const x of d) if (x[1] < best[1]) best = x;
  return best[0];
}

/** A fixed end: a point and the side it leaves by. */
export interface Anchor {
  x: number;
  y: number;
  side?: Side;
}

/** The point a port name gives on a node placed at `box`, with the side
 *  it leaves by, or undefined when the name gives no point. */
export function anchorOf(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  box: Rect,
  port: string | undefined
): Anchor | undefined {
  if (!node || port === undefined) return undefined;
  const placed = { ...node, x: box.x, y: box.y, w: box.w, h: box.h };
  const a = resolvePort(shapes, placed, port);
  if (!a) return undefined;
  const side = a.dir ?? portSide(shapes, placed, port);
  return side ? { x: a.x, y: a.y, side } : { x: a.x, y: a.y };
}

/** Whether a port name is one of the four sides. */
export function isSide(port: string | undefined): port is Side {
  return port !== undefined && (SIDES as readonly string[]).includes(port);
}
