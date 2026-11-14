/* What the commands that move and resize nodes do to the bends of the
   lines at them. A line a person bent keeps its bends when one end moves;
   only the bends that would make it turn back on itself, or that the moved
   box now covers, go (`prunedBends`). A line whose two ends move by the
   same offset is carried whole by the `move` op. Mind maps, trees and
   sequence diagrams keep their own rules: their bends go whenever an end
   moves, as they always have. */

import { keptBends, type MovedBox, sameChange } from '../geometry/bends';
import type { Rect } from '../geometry/types';
import { isSequenceDoc } from '../model/backdrop';
import { layoutOf } from '../model/layout-of';
import type { Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import { isLocked, lookup } from './model';
import type { CommandContext } from './types';

/** The box of a node or group: its own place and size where the document
 *  gives them, the rest from `boxes` (as the view drew it). */
export function boxOf(
  ctx: CommandContext,
  id: Id,
  boxes: Readonly<Record<Id, Rect>> | undefined
): Rect | undefined {
  const found = lookup(ctx.doc, id);
  if (!found || found.kind === 'edge') return undefined;
  const el = found.el as { x?: number; y?: number; w?: number; h?: number };
  const drawn = boxes?.[id];
  const x = el.x ?? drawn?.x;
  const y = el.y ?? drawn?.y;
  const w = el.w ?? drawn?.w;
  const h = el.h ?? drawn?.h;
  if (x === undefined || y === undefined || w === undefined || h === undefined)
    return undefined;
  return { x, y, w, h };
}

/** Whether a document's lines keep their bends through a move: not in a
 *  mind map, a tree or a sequence diagram. */
function keepsBends(ctx: CommandContext): boolean {
  const layout = layoutOf(ctx.doc);
  return layout !== 'radial' && layout !== 'tree' && !isSequenceDoc(ctx.doc);
}

/**
 * The ops that drop the bends no longer kept by the lines at what moved:
 * `moved` gives each moved or resized node's (or group's) box before and
 * after, and `boxes` the drawn boxes of nodes whose size the document
 * leaves to layout. Locked lines keep theirs. In a mind map, a tree or a
 * sequence diagram, every line with an end that moved on its own loses its
 * bends, as before.
 */
export function bendOps(
  ctx: CommandContext,
  moved: ReadonlyMap<Id, MovedBox>,
  boxes: Readonly<Record<Id, Rect>> | undefined
): Op[] {
  const ops: Op[] = [];
  if (moved.size === 0) return ops;
  const keeps = keepsBends(ctx);
  const boxAt = (id: Id) => boxOf(ctx, id, boxes);
  for (const e of ctx.doc.edges) {
    if (!e.waypoints || isLocked(ctx, e.id)) continue;
    const a = moved.get(e.from);
    const b = moved.get(e.to);
    if (!a && !b) continue;
    let next: readonly Point[] | undefined;
    if (e.from === e.to)
      // A loop is drawn round its node: its bends hold through a move and
      // go with a new size.
      next =
        a && (a.now.w !== a.was.w || a.now.h !== a.was.h) ? [] : e.waypoints;
    else if (!keeps) next = a && b && sameChange(a, b) ? e.waypoints : [];
    else next = keptBends(e, moved, boxAt);
    if (!next || next === e.waypoints) continue;
    ops.push(
      next.length === 0
        ? { op: 'update', id: e.id, unset: ['waypoints'] }
        : {
            op: 'update',
            id: e.id,
            set: { waypoints: next.map(p => ({ x: p.x, y: p.y })) },
          }
    );
  }
  return ops;
}
