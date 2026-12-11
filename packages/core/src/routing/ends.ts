/* What each end of an edge asks for: the side or named port it attaches
   at, and the straight run it needs for its arrowhead (the heads' sizes
   are in `shapes/heads.ts`).

   The last run into a node must hold a corner and the whole head, or the
   head sits on a stretch shorter than itself and the corner shows
   through it. */

import { facingSide, isTurned, type Rotated } from '../geometry/angle';
import {
  contentToPage,
  type Flips,
  isFlipped,
  mirrorSide,
} from '../geometry/flip';
import type {
  ArrowHead,
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Side,
} from '../model';
import { isSide } from '../model/constants';
import { END_FIELDS, type EndName, type MergeRefusal } from '../model/ends';
import { ROUTER_DEFAULTS } from '../router/types';
import {
  DEFAULT_STROKE,
  headLength,
  headScale,
  headsOf,
} from '../shapes/heads';
import { resolvePort, shapePorts } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import type { EndPoint } from './end-point';
import { endKind, pointBusKey } from './merged';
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
 * On a node mirrored and turned as `turn` says, the page side that side
 * is drawn on once mirrored (`mirrorSide`) and turned (`facingSide`).
 * Undefined when the shape has no such port.
 */
export function portSide(
  shapes: ShapeRegistry,
  node: DiagramNode,
  port: string | undefined,
  turn?: { readonly angle?: number } & Flips
): Side | undefined {
  if (turn && (turn.angle !== undefined || isFlipped(turn))) {
    const own = portSide(shapes, node, port);
    return own && facingSide(mirrorSide(own, turn), turn.angle);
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
 *  it leaves by, or undefined when the name gives no point. On a mirrored
 *  or turned box the point is mirrored and turned with it and the side is
 *  the page side its own side is drawn on (`mirrorSide`, `facingSide`). */
export function anchorOf(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  box: Rotated & Flips,
  port: string | undefined
): EndPoint | undefined {
  if (!node || port === undefined) return undefined;
  if (isTurned(box) || isFlipped(box)) {
    const flat = anchorOf(
      shapes,
      node,
      { x: box.x, y: box.y, w: box.w, h: box.h },
      port
    );
    if (!flat) return undefined;
    const p = contentToPage(box, box, flat);
    return {
      x: p.x,
      y: p.y,
      side: facingSide(mirrorSide(flat.side, box), box.angle),
    };
  }
  const placed = { ...node, x: box.x, y: box.y, w: box.w, h: box.h };
  const a = resolvePort(shapes, placed, port);
  if (!a) return undefined;
  // A port the shape resolves always has a side: its own direction, else
  // the side it lies nearest.
  const side = a.dir ?? portSide(shapes, placed, port);
  return side && { x: a.x, y: a.y, side };
}

export { BUS_HEADS } from './merged';

/**
 * The name of the bus an end of `edge` may ride, from the document alone,
 * or undefined when it rides none: ends with the same name are merged,
 * drawn as one line from their shared point until each turns off to its
 * own end. Like ends written on one point of one node are merged: the
 * same side with the same place, or the same named port of its shape,
 * whatever they draw there (the head's name, `tail` for an arrow's tail,
 * `plain` for a line with no heads). At the middle of a side with no
 * place only three kinds merge: the tail of an arrow (no head, with one
 * at the other end), a tree head (`BUS_HEADS`), and a parent's `from` end
 * in an org chart whose lines draw no head; other arrowheads there are
 * spread along the side. Ends of one name also agree in dash, stroke
 * width and how the line is drawn; colour is not read. A line bent by
 * hand rides one too, sharing the straight stretch into the point and
 * keeping its bends. An end with an end label there, a hidden line, a
 * message, a self-loop, an end on a group and an end on a bar never ride
 * one.
 * Whether a name has two ends that may ride it, and the rule for two
 * lines to the same far node, are `busesOf`'s.
 */
export function busKey(
  edge: DiagramEdge,
  end: 'from' | 'to',
  doc: DiagramDoc,
  shapes: ShapeRegistry
): string | undefined {
  return pointBusKey(
    edge,
    end,
    doc,
    (node, port) => portSide(shapes, node, port) !== undefined
  );
}

/**
 * The first reason two line ends written on one point would not merge
 * there, or null when they would: an end label at either end
 * (`end-label`), a different mark at that end (`mark`: an arrow's tail, a
 * line with no heads and each arrowhead are each their own), dash
 * (`dash`), stroke width (`width`) or way of drawing the line
 * (`routing`). Colour and opacity may differ. Where the ends are, and
 * whether the lines may take part at all, are not read: `busesOf` says
 * which ends do merge.
 */
export function unlikeEnds(
  doc: DiagramDoc,
  a: { edge: DiagramEdge; end: EndName },
  b: { edge: DiagramEdge; end: EndName }
): MergeRefusal | null {
  if (
    a.edge[END_FIELDS[a.end].label] !== undefined ||
    b.edge[END_FIELDS[b.end].label] !== undefined
  )
    return 'end-label';
  if (endKind(a.edge, a.end, doc) !== endKind(b.edge, b.end, doc))
    return 'mark';
  if (
    (a.edge.dash === true) !== (b.edge.dash === true) ||
    (a.edge.dash === true &&
      (a.edge.dashStyle === 'dotted') !== (b.edge.dashStyle === 'dotted'))
  )
    return 'dash';
  if (
    (a.edge.style?.strokeWidth ?? DEFAULT_STROKE) !==
    (b.edge.style?.strokeWidth ?? DEFAULT_STROKE)
  )
    return 'width';
  if (routingOf(doc, a.edge) !== routingOf(doc, b.edge)) return 'routing';
  return null;
}
