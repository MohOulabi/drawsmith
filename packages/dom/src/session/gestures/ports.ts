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
  type Rect,
  type ShapeRegistry,
} from '@drawsmith/core';
import { lookup } from '@drawsmith/core/edit';
import type { Picture } from '../picture';
import { SIDE_OUT } from '../sides';

/** Side of a connection point as drawn, in screen pixels. */
export const PORT_SIZE = 8;
/** Side of the square round a connection point that a press finds it in,
 *  in screen pixels. */
export const PORT_HIT = 16;
/** How far outside the node's box a connection point sits, in screen
 *  pixels: beyond the reach of the resize handles, which end 12 pixels
 *  out. */
export const PORT_OFFSET = 20;
/** Whether node `id` can give or take an edge drawn with the pointer: a
 *  drawn node, not locked, in a picture whose positions are the
 *  document's (not a sequence diagram or a mind map). The policy's switch
 *  is the gesture's business. */
export function connectable(
  picture: Picture | null,
  doc: DiagramDoc,
  id: Id
): boolean {
  if (!picture?.editable) return false;
  const found = lookup(doc, id);
  return (
    found?.kind === 'node' &&
    !found.el.locked &&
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
 *  each side, then the ports its shape names. */
export function portPlaces(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect,
  offset: number
): PortPlace[] {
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
