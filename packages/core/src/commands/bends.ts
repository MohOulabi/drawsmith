/* What the commands that move and resize nodes do to the bends of the
   lines at them. A line a person bent keeps its bends when one end moves;
   only the bends that would make it turn back on itself, or that the moved
   box now covers, go (`prunedBends`). A line whose two ends move by the
   same offset is carried whole by the `move` op. This holds in every
   diagram where bends can be set (`editingOf(doc, id).bends`), trees and org
   charts among them; in a mind map or a sequence diagram, whose layouts
   draw every line, a bend that arrived with the document goes whenever an
   end moves. */

import {
  bendsAfter,
  keptBends,
  type MovedBox,
  sameChange,
} from '../geometry/bends';
import type { Rect } from '../geometry/types';
import { editingReader } from '../model/editing';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import type { HostLayouts } from '../parts/layouts';
import { boxOf, type DrawnBoxes } from './boxes';
import { isLocked } from './model';
import type { CommandContext } from './types';

/** The op that writes `next` as the bends of `e`, or undefined when that
 *  changes nothing (`bendsAfter`). */
export function bendOp(
  e: DiagramEdge,
  next: readonly Point[] | undefined
): Op | undefined {
  const after = bendsAfter(e, next);
  if (after === undefined) return undefined;
  return after === null
    ? { op: 'update', id: e.id, unset: ['waypoints'] }
    : { op: 'update', id: e.id, set: { waypoints: after } };
}

/** How `bendChangeOps` reads the document. */
export interface BendChangeOptions {
  /** Whether a line is locked, and keeps its bends whatever moves.
   *  Absent: no line is. */
  isLocked?: (id: Id) => boolean;
  /** What the host says about layout, which decides whether bends are
   *  kept (`editingOf`): a command context or a store's state. Absent: the
   *  engine's own choice of layout. */
  host?: HostLayouts;
}

/**
 * The ops that drop the bends no longer kept by the lines of `doc` at
 * what moved: `moved` gives each moved or resized node's (or group's) box
 * before and after, and `boxAt` the box of an end that stayed. Locked
 * lines keep theirs. A loop keeps its bends through a move and loses them
 * with a new size. In a mind map or a sequence diagram, where bends are
 * not kept (`editingOf`), every line with an end that moved on its own
 * loses its bends. Moves
 * and resizes, and the session after the layout keeper moved nodes, all
 * call it. @internal
 */
export function bendChangeOps(
  doc: DiagramDoc,
  moved: ReadonlyMap<Id, MovedBox>,
  boxAt: (id: Id) => Rect | undefined,
  options: BendChangeOptions = {}
): Op[] {
  const ops: Op[] = [];
  if (moved.size === 0) return ops;
  const editing = editingReader(doc, options.host);
  for (const e of doc.edges) {
    if (!e.waypoints || options.isLocked?.(e.id)) continue;
    const a = moved.get(e.from);
    const b = moved.get(e.to);
    if (!a && !b) continue;
    let next: readonly Point[] | undefined;
    if (e.from === e.to)
      // A loop is drawn round its node: its bends hold through a move and
      // go with a new size.
      next =
        a && (a.now.w !== a.was.w || a.now.h !== a.was.h) ? [] : e.waypoints;
    else if (!editing(e.id).bends)
      next = a && b && sameChange(a, b) ? e.waypoints : [];
    else next = keptBends(e, moved, boxAt);
    const op = bendOp(e, next);
    if (op) ops.push(op);
  }
  return ops;
}

/**
 * The ops that drop the bends no longer kept by the lines at what moved,
 * for a command: `boxes` gives the drawn boxes of ends that stayed
 * (`boxOf`), and locked lines keep theirs (`bendChangeOps`).
 */
export function bendOps(
  ctx: CommandContext,
  moved: ReadonlyMap<Id, MovedBox>,
  boxes: DrawnBoxes | undefined
): Op[] {
  return bendChangeOps(ctx.doc, moved, id => boxOf(ctx.doc, boxes, id), {
    isLocked: id => isLocked(ctx, id),
    host: ctx,
  });
}
