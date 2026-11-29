// The connection points of a node: the middle of each side and the ports
// its shape names, where each attaches on the outline and is drawn a
// little outside it, and which nodes can take a line at all. Connecting,
// adding a connected node and the session's hit test share them.

import {
  type DiagramDoc,
  type DiagramNode,
  type Id,
  nodeAnchors,
  type Point,
  type ShapeRegistry,
} from '@drawsmith/core';
import { lookup } from '@drawsmith/core/edit';
import { lockedBy, type Rotated, toPage, turnedWay } from '@drawsmith/core/svg';
import type { Picture } from '../picture';
import { ownFrame, SIDE_OUT } from '../sides';

/** Side of a connection point as drawn, in screen pixels. */
export const PORT_SIZE = 8;
/** Side of the square round a connection point that a press finds it in,
 *  in screen pixels. */
export const PORT_HIT = 16;
/** How far outside the node's box a connection point sits, in screen
 *  pixels: beyond the reach of the resize handles, which end 12 pixels
 *  out. */
export const PORT_OFFSET = 20;
/** Whether node `id` can take an edge drawn with the pointer: a drawn
 *  node, not locked and not hidden. Whether one may start there, and the
 *  policy's switch, are the gesture's business. */
export function connectable(
  picture: Picture | null,
  doc: DiagramDoc,
  id: Id
): boolean {
  if (!picture) return false;
  const found = lookup(doc, id);
  return (
    found?.kind === 'node' &&
    lockedBy(doc, id) === undefined &&
    !found.el.hidden &&
    picture.node(id) !== undefined
  );
}

/** One connection point of a node: where it attaches on the outline,
 *  where it is drawn outside it, and the way an edge leaves through it. */
export interface PortPlace {
  id: Id;
  port: string;
  /** On the node. */
  at: Point;
  /** Where it is drawn, `offset` canvas units out. */
  x: number;
  y: number;
  /** The way out of the node, a unit vector. */
  out: Point;
}

/** The connection points of node `node` drawn in `box`: the middle of
 *  each side, then the ports its shape names. On a turned box, each is
 *  found on the box before turning and turned with it, its way out turned
 *  too, so it stands off the turned side. */
export function portPlaces(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rotated,
  offset: number
): PortPlace[] {
  if (box.angle) {
    return portPlaces(shapes, node, ownFrame(box), 0).map(p => {
      const at = toPage(box, p.at);
      const out = turnedWay(box, p.out);
      return {
        ...p,
        at,
        x: at.x + out.x * offset,
        y: at.y + out.y * offset,
        out,
      };
    });
  }
  const placed = { ...node, x: box.x, y: box.y, w: box.w, h: box.h };
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return nodeAnchors(shapes, placed).map(a => {
    let out = a.dir ? SIDE_OUT[a.dir] : undefined;
    if (!out) {
      const dx = (a.x - cx) / (box.w || 1);
      const dy = (a.y - cy) / (box.h || 1);
      const len = Math.hypot(dx, dy);
      out = len > 0 ? { x: dx / len, y: dy / len } : { x: 0, y: -1 };
    }
    return {
      id: node.id,
      port: a.name,
      at: { x: a.x, y: a.y },
      x: a.x + out.x * offset,
      y: a.y + out.y * offset,
      out,
    };
  });
}
