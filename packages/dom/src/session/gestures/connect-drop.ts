// What letting go of a line being drawn or an end being moved does, and
// the preview line drawn until then: plain records the connect gesture
// turns into one `connect` or `reconnect`.

import type { DiagramEdge, Id, Point } from '@drawsmith/core';
import type { EndWrite } from './merge-point';

/** How far the preview runs straight out of a side, in canvas units. */
const STUB = 16;
/**
 * A preview of an edge from `start`, leaving along `out`, to `end`,
 * arriving along `into` when it ends at a node: an orthogonal line with a
 * short straight run at each attached end, or with `plain` a straight one.
 */
export function previewLine(
  start: Point,
  out: Point | null,
  end: Point,
  into: Point | null,
  plain = false
): Point[] {
  if (plain) return [start, end];
  const a = out
    ? { x: start.x + out.x * STUB, y: start.y + out.y * STUB }
    : start;
  const b = into ? { x: end.x - into.x * STUB, y: end.y - into.y * STUB } : end;
  const across = out
    ? Math.abs(out.x) >= Math.abs(out.y)
    : Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const intoAcross = into ? Math.abs(into.x) >= Math.abs(into.y) : !across;
  const pts: Point[] = [start, a];
  if (across) {
    if (intoAcross) {
      const mx = (a.x + b.x) / 2;
      pts.push({ x: mx, y: a.y }, { x: mx, y: b.y });
    } else pts.push({ x: b.x, y: a.y });
  } else if (!intoAcross) {
    const my = (a.y + b.y) / 2;
    pts.push({ x: a.x, y: my }, { x: b.x, y: my });
  } else pts.push({ x: a.x, y: b.y });
  pts.push(b, end);
  return pts.filter(
    (p, i) => i === 0 || p.x !== pts[i - 1]?.x || p.y !== pts[i - 1]?.y
  );
}

/** Where a drag would end: a node, and the port on it when it snapped to
 *  one, with the place along that side when the end was slid along it or
 *  dropped on the end of other lines, and then the ends of those lines
 *  that take the same place. */
export interface Drop {
  id: Id;
  port?: string;
  at?: number;
  also?: EndWrite[];
  /** The lines on that point the end will merge with, when it will. */
  merges?: readonly Id[];
}

/** What a drop does: the command to run, with the ends of other lines it
 *  writes in the same step, or nothing. */
export type DropAction =
  | {
      type: 'connect';
      from: Id;
      to: Id;
      fromPort?: string;
      toPort?: string;
      toAt?: number;
      also?: EndWrite[];
      merges?: readonly Id[];
    }
  | {
      type: 'reconnect';
      id: Id;
      end: 'from' | 'to';
      target: Id;
      port?: string;
      at?: number;
      also?: EndWrite[];
      merges?: readonly Id[];
    }
  | { type: 'none' };

/** What a drag that started a new edge at `from` (on `fromPort`, or on
 *  the body) does when it ends at `drop`: nothing without a drop, nothing
 *  on its own node unless the pointer left it first (then a loop). */
export function newEdgeDrop(
  from: Id,
  fromPort: string | undefined,
  drop: Drop | null,
  left: boolean
): DropAction {
  if (!drop || (drop.id === from && !left)) return { type: 'none' };
  return {
    type: 'connect',
    from,
    to: drop.id,
    ...(fromPort !== undefined ? { fromPort } : {}),
    ...(drop.port !== undefined ? { toPort: drop.port } : {}),
    ...(drop.at !== undefined ? { toAt: drop.at } : {}),
    ...(drop.also ? { also: drop.also } : {}),
    ...(drop.merges ? { merges: drop.merges } : {}),
  };
}

/** What dragging the `end` of `edge` to `drop` does: nothing without a
 *  drop, else that end moves there, with the port it snapped to. */
export function moveEndDrop(
  edge: DiagramEdge,
  end: 'from' | 'to',
  drop: Drop | null
): DropAction {
  if (!drop) return { type: 'none' };
  return {
    type: 'reconnect',
    id: edge.id,
    end,
    target: drop.id,
    ...(drop.port !== undefined ? { port: drop.port } : {}),
    ...(drop.at !== undefined ? { at: drop.at } : {}),
    ...(drop.also ? { also: drop.also } : {}),
    ...(drop.merges ? { merges: drop.merges } : {}),
  };
}
