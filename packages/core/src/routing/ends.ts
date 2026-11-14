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
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  SIDES,
  type Side,
} from '../model';
import { headHalfWidth, headLength, headOutline } from '../shapes/heads';
import { resolvePort, shapePorts } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import { routingOf } from './routing-of';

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

/** The heads whose ends at one point of a node ride a bus as tree heads:
 *  a class diagram's generalisation and realisation, aggregation and
 *  composition. */
export const BUS_HEADS: readonly ArrowHead[] = [
  'triangle',
  'diamond',
  'diamondFilled',
];

/**
 * The name of the bus an end of `edge` may ride, from the document alone,
 * or undefined when it rides none: ends with the same name are drawn as
 * one line from their shared point until each turns off to its own end.
 * An end may ride one when it is at a point its document names (the
 * middle of a side with no place, a named port of its shape, or a place
 * on a side) and it is the tail of an arrow (no head, with one at the
 * other end), a tree head (`BUS_HEADS`), or a parent's `from` end in an
 * org chart whose lines draw no head. Ends of one name also agree in
 * dash, stroke width and how the line is drawn; colour is not read. An
 * end with an end label there, a line bent by hand, a hidden line, a
 * message, a self-loop and an end on a group never ride one. Whether a
 * name has two ends that may ride it, and the rule for two lines to the
 * same far node, are `busesOf`'s.
 */
export function busKey(
  edge: DiagramEdge,
  end: 'from' | 'to',
  doc: DiagramDoc,
  shapes: ShapeRegistry
): string | undefined {
  if (edge.hidden || edge.variant === 'message' || edge.from === edge.to)
    return undefined;
  if (edge.waypoints && edge.waypoints.length > 0) return undefined;
  if ((end === 'from' ? edge.fromLabel : edge.toLabel) !== undefined)
    return undefined;
  const id = end === 'from' ? edge.from : edge.to;
  const node = doc.nodes.find(n => n.id === id);
  if (!node || node.hidden) return undefined;
  const port = end === 'from' ? edge.fromPort : edge.toPort;
  if (port === undefined) return undefined;
  const at = end === 'from' ? edge.fromAt : edge.toAt;
  let point: string;
  if (isSide(port)) point = at === undefined ? port : `${port}@${at}`;
  else if (portSide(shapes, node, port) !== undefined) point = `:${port}`;
  else return undefined;
  const heads = headsOf(edge);
  const own = heads[end];
  const other = heads[end === 'from' ? 'to' : 'from'];
  let kind: string;
  if (own === 'none' && other !== 'none') kind = 'tail';
  else if (BUS_HEADS.includes(own)) kind = own;
  else if (
    doc.kind === 'org' &&
    end === 'from' &&
    own === 'none' &&
    other === 'none'
  )
    kind = 'parent';
  else return undefined;
  const stroke = edge.style?.strokeWidth ?? DEFAULT_STROKE;
  const dash = edge.dash === true ? 'dash' : 'line';
  return `${id}\n${point}\n${kind}\n${dash}\n${stroke}\n${routingOf(doc, edge)}`;
}
