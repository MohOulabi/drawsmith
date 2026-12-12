// Where a dragged line end may land on the end of other lines, and what
// such a drop writes, for the connect gesture when the session has
// `mergeOnDrop`. A merge point is the drawn end of one or more lines on a
// node; a drop there puts the dragged end on the same side and place, so
// lines that look alike run into the node as one. Plain functions over the
// document and the picture.

import type {
  DiagramDoc,
  DiagramEdge,
  HostLayouts,
  Id,
  Point,
  ShapeRegistry,
} from '@drawsmith/core';
import { editingOf, lockedBy, regionLines } from '@drawsmith/core/document';
import { isSide, lookup } from '@drawsmith/core/edit';
import {
  busesOf,
  fixedEndNear,
  type MergeRefusal,
  unlikeEnds,
} from '@drawsmith/core/routing/edit';
import { endFields } from '../ends';
import type { Picture } from '../picture';

type EndName = 'from' | 'to';

/** One end of a line. */
export interface LineEnd {
  edge: DiagramEdge;
  end: EndName;
}

/** The drawn end of one or more lines on node `id`, at `x`, `y`. */
export interface MergePoint {
  id: Id;
  x: number;
  y: number;
  /** The ends drawn there, the first the one whose point is read. */
  ends: LineEnd[];
}

/** An end of another line written by a drop, to the point it lands on. */
export interface EndWrite {
  id: Id;
  end: EndName;
  target: Id;
  port: string;
  at: number;
}

/**
 * The merge points on the nodes `nodes`: each drawn end of a line on one
 * of them, ends drawn at one point together, that a drop may land on. Left
 * out: the line `skip` (the one dragged), hidden lines, messages, self
 * loops, lines a region draws or whose ends cannot be set, ends on a
 * hidden node or on a fork or join bar (groups and frames are not nodes),
 * and the end of a locked line unless it is at a stated place or a named
 * port, since a locked line is never written to.
 */
export function mergePoints(
  doc: DiagramDoc,
  picture: Picture,
  host: HostLayouts | undefined,
  nodes: readonly Id[],
  skip: Id | undefined
): MergePoint[] {
  const out: MergePoint[] = [];
  const own = regionLines(doc);
  for (const edge of doc.edges) {
    if (
      edge.id === skip ||
      edge.hidden ||
      edge.variant === 'message' ||
      edge.from === edge.to ||
      own.has(edge.id) ||
      !editingOf(doc, edge.id, host).ends
    )
      continue;
    const path = picture.edge(edge.id)?.points;
    if (!path || path.length < 2) continue;
    for (const end of ['from', 'to'] as const) {
      const id = edge[end];
      if (!nodes.includes(id)) continue;
      const found = lookup(doc, id);
      if (found?.kind !== 'node' || found.el.hidden || found.el.shape === 'bar')
        continue;
      const { port, at } = endFields(edge, end);
      if (
        lockedBy(doc, edge.id) !== undefined &&
        (port === undefined || (isSide(port) && at === undefined))
      )
        continue;
      const p = (end === 'from' ? path[0] : path.at(-1)) as Point;
      const there = out.find(
        m =>
          m.id === id && Math.abs(m.x - p.x) < 0.5 && Math.abs(m.y - p.y) < 0.5
      );
      if (there) there.ends.push({ edge, end });
      else out.push({ id, x: p.x, y: p.y, ends: [{ edge, end }] });
    }
  }
  return out;
}

/** What a drop on a merge point writes: the dragged end's side or port
 *  and place, and the ends of other lines there that must take the same
 *  place. Null when the point has no side to give. */
export interface MergeWrite {
  port: string;
  at?: number;
  also: EndWrite[];
}

/**
 * What a drop on `point` writes, by its first end: a named port or a
 * side and place are taken as they are; a side with no place is taken as
 * it is when `merges(withoutPlace)` says the lines then merge by
 * themselves, and otherwise every end there and the dragged one are put
 * at the middle of the side; an end with no side gets the side it is
 * drawn on, at its middle, as does every end there.
 */
export function mergeWrite(
  point: MergePoint,
  picture: Picture,
  shapes: ShapeRegistry,
  doc: DiagramDoc,
  merges: (sideOnly: MergeWrite) => boolean
): MergeWrite | null {
  const first = point.ends[0] as LineEnd;
  const { port, at } = endFields(first.edge, first.end);
  if (port !== undefined && (!isSide(port) || at !== undefined))
    return { port, ...(at !== undefined ? { at } : {}), also: [] };
  if (port !== undefined) {
    const sideOnly: MergeWrite = { port, also: [] };
    if (merges(sideOnly)) return sideOnly;
  }
  let side = port;
  if (side === undefined) {
    const found = lookup(doc, point.id);
    const box = picture.node(point.id);
    if (found?.kind !== 'node' || !box) return null;
    side = fixedEndNear(shapes, found.el, box, point, Infinity)?.side;
    if (side === undefined) return null;
  }
  const also: EndWrite[] = [];
  for (const e of point.ends) {
    const f = endFields(e.edge, e.end);
    if (f.port === side && f.at === 0.5) continue;
    // A locked line is never written to.
    if (lockedBy(doc, e.edge.id) !== undefined) return null;
    also.push({
      id: e.edge.id,
      end: e.end,
      target: point.id,
      port: side,
      at: 0.5,
    });
  }
  return { port: side, at: 0.5, also };
}

/** Whether the dragged end merges at a point in the document after the
 *  drop, and with how many lines; else why not. */
export interface MergeResult {
  merges: boolean;
  /** Merging: how many other lines it runs in with. Else how many lines
   *  end on the point. */
  count: number;
  /** Not merging: the first way the lines differ, when one does. */
  reason: MergeRefusal | null;
}

/** Whether `dragged` and `target`, ends in the document `after`, merge
 *  there (they ride one bus, as the drawing reads it), with how many
 *  lines, else the first way they differ. `onPoint` is how many lines end
 *  on the point besides the dragged one. */
export function mergeResult(
  after: DiagramDoc,
  shapes: ShapeRegistry,
  dragged: LineEnd,
  target: LineEnd,
  onPoint: number
): MergeResult {
  const buses = busesOf(after, shapes);
  const bus = buses.get(dragged.edge.id)?.[dragged.end];
  if (bus !== undefined && buses.get(target.edge.id)?.[target.end] === bus) {
    let count = -1;
    for (const b of buses.values()) {
      if (b.from === bus) count++;
      if (b.to === bus) count++;
    }
    return { merges: true, count, reason: null };
  }
  return {
    merges: false,
    count: onPoint,
    reason: unlikeEnds(after, dragged, target),
  };
}
