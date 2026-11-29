/* What each end of an edge asks for: the side or named port it attaches
   at, and the straight run it needs for its arrowhead (the heads' sizes
   are in `shapes/heads.ts`).

   The last run into a node must hold a corner and the whole head, or the
   head sits on a stretch shorter than itself and the corner shows
   through it. */

import { facingSide, isTurned, type Rotated, toPage } from '../geometry/angle';
import type {
  ArrowHead,
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Side,
} from '../model';
import { isSide } from '../model/constants';
import { regionsOf } from '../model/region';
import { ROUTER_DEFAULTS } from '../router/types';
import {
  DEFAULT_STROKE,
  headLength,
  headScale,
  headsOf,
} from '../shapes/heads';
import { isBar, resolvePort, shapePorts } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import type { EndPoint } from './end-point';
import { routingOf } from './routing-of';

/** Air between the head and the corner before it. */
const AIR = 4;
/** No end keeps a shorter run than this. */
const MIN_RUN = 20;

/** The straight run an end with `head` keeps on a line of `stroke`: a
 *  corner, the head and a little air. Undefined for an end with no head,
 *  which needs no more than the router's own clearance. */
export function headRun(head: ArrowHead, stroke: number): number | undefined {
  if (head === 'none') return undefined;
  return Math.max(
    MIN_RUN,
    Math.ceil(
      ROUTER_DEFAULTS.cornerRadius +
        headLength(head) * headScale(1, stroke) +
        AIR
    )
  );
}

/** The run kept at an end with no head: the router's own clearance. */
export const BARE_RUN: number = ROUTER_DEFAULTS.margin;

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

/**
 * The side a port name stands for on `node`: the side itself, or the side
 * a named port of its shape faces (its direction, else the nearest side).
 * On a node turned by `angle`, the page side that side now faces
 * (`facingSide`). Undefined when the shape has no such port.
 */
export function portSide(
  shapes: ShapeRegistry,
  node: DiagramNode,
  port: string | undefined,
  angle?: number
): Side | undefined {
  if (angle !== undefined) {
    const own = portSide(shapes, node, port);
    return own && facingSide(own, angle);
  }
  if (port === undefined) return undefined;
  if (isSide(port)) return port;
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

/** The point a port name gives on a node placed at `box`, with the side
 *  it leaves by, or undefined when the name gives no point. On a turned
 *  box the point turns with it and the side is the page side its own side
 *  faces (`facingSide`). */
export function anchorOf(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  box: Rotated,
  port: string | undefined
): EndPoint | undefined {
  if (!node || port === undefined) return undefined;
  if (isTurned(box)) {
    const flat = anchorOf(
      shapes,
      node,
      { x: box.x, y: box.y, w: box.w, h: box.h },
      port
    );
    if (!flat) return undefined;
    const p = toPage(box, flat);
    return { x: p.x, y: p.y, side: facingSide(flat.side, box.angle) };
  }
  const placed = { ...node, x: box.x, y: box.y, w: box.w, h: box.h };
  const a = resolvePort(shapes, placed, port);
  if (!a) return undefined;
  // A port the shape resolves always has a side: its own direction, else
  // the side it lies nearest.
  const side = a.dir ?? portSide(shapes, placed, port);
  return side && { x: a.x, y: a.y, side };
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
 * message, a self-loop, an end on a group and an end on a bar never ride
 * one. Whether a name has two ends that may ride it, and the rule for two
 * lines to the same far node, are `busesOf`'s.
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
  // The ends on a fork or join bar are spread along it (`barEnds`), never
  // gathered at one point.
  if (!node || node.hidden || isBar(node)) return undefined;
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
    !regionsOf(doc).at.has(edge.id) &&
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
