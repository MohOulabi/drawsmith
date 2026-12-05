/* The room a person gives the parts of a sequence diagram: how much more
   or less space a lifeline has before it, or a message above it, than
   the layout would give it (`room`), and how far a header drops below
   the top row (`drop`). The layout adds each room to everything after
   it, so a part moves and everything after it with it. `respace` works
   out the room that puts each part of a row where it is wanted, the
   fewest that do, so a drag of one part leaves the others where they
   are drawn. It reads numbers and writes nothing; `moveLifeline` and
   `moveMessage` write what it gives. */

import type { DiagramDoc, DiagramNode, Id, Point } from '../model/types';
import type { Op } from '../ops/types';
import type { SequenceParts } from './sequence';

export {
  respace,
  rowRooms,
  type SpacedPart,
} from '../model/sequence-rooms';

/** The ops that give the elements of `list` the room `rooms` says: a
 *  number sets it, null gives it back. Elements named that are not in
 *  `list`, or hold that room already, are left out. */
export function roomOps(
  list: readonly { id: Id; room?: number }[],
  rooms: Readonly<Record<Id, number | null>> | undefined
): Op[] {
  const ops: Op[] = [];
  if (!rooms) return ops;
  for (const el of list) {
    if (!Object.hasOwn(rooms, el.id)) continue;
    const want = rooms[el.id];
    if (want === null) {
      if (el.room !== undefined)
        ops.push({ op: 'update', id: el.id, unset: ['room'] });
      continue;
    }
    if (typeof want !== 'number' || !Number.isFinite(want)) continue;
    const room = Math.round(want);
    if (el.room !== room) ops.push({ op: 'update', id: el.id, set: { room } });
  }
  return ops;
}

/** The op that drops a lifeline's header `drop` below the top row (null:
 *  on the row), when that changes it. */
export function dropOp(
  node: DiagramNode,
  drop: number | null | undefined
): Op | null {
  if (drop === undefined) return null;
  if (drop === null || (Number.isFinite(drop) && Math.round(drop) === 0))
    return node.drop === undefined
      ? null
      : { op: 'update', id: node.id, unset: ['drop'] };
  if (!Number.isFinite(drop)) return null;
  const set = Math.round(drop);
  return node.drop === set
    ? null
    : { op: 'update', id: node.id, set: { drop: set } };
}

/** The op that stores `origin` as the corner the region `region` of
 *  `doc` is drawn from, when it changes it. */
export function originOp(
  doc: DiagramDoc,
  region: Id | null,
  origin: Point | undefined
): Op | null {
  if (!origin || region === null) return null;
  const g = doc.groups?.find(x => x.id === region);
  if (!g || !Number.isFinite(origin.x) || !Number.isFinite(origin.y))
    return null;
  const x = Math.round(origin.x);
  const y = Math.round(origin.y);
  return g.x === x && g.y === y
    ? null
    : { op: 'update', id: region, set: { x, y } };
}

/** Whether the sequence diagram `seq` of `doc` is drawn right to left. */
export function rightToLeft(doc: DiagramDoc, seq: SequenceParts): boolean {
  if (seq.region === null) return doc.direction === 'RL';
  return doc.groups?.find(g => g.id === seq.region)?.layout?.direction === 'RL';
}
