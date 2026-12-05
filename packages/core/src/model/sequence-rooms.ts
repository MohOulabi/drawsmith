/* The arithmetic of the room a person gives the parts of a sequence
   diagram: the room that puts each part of a row where it is wanted, the
   fewest that do. It reads numbers and writes nothing, so a command and
   a kind's move work it out the same way. */

import type { Id } from './types';

/** One part of a row of a sequence diagram, as `respace` reads it. */
export interface SpacedPart {
  /** Where the layout puts it with no room given to anything, along the
   *  row: a lifeline's tail across, or a message's line down. */
  readonly auto: number;
  /** Where it is wanted. */
  readonly wanted: number;
  /** The room it holds now; undefined when it holds none. */
  readonly room: number | undefined;
  /** Give its room back when it lands where the layout would put it. */
  readonly automatic?: boolean;
}

/**
 * The room of each part of a row (lifelines in drawing order, or messages
 * in time order) that puts every part where it is wanted, in whole units.
 * The layout draws part k at its automatic place moved by the room of
 * every part up to it, so part k's room is how much further it is wanted
 * from its automatic place than the part before it. The first part's room
 * counts only with `first` (a message's, never a lifeline's), and is kept
 * otherwise. A part that needs no room and held none keeps none, and one
 * marked `automatic` gives its room back where it needs none. Less than
 * none counts only after a part that holds room, so the part before such
 * a one is given none (0) when it held none.
 */
export function respace(
  row: readonly SpacedPart[],
  first = false
): (number | undefined)[] {
  const out: (number | undefined)[] = [];
  let before = 0;
  row.forEach((p, k) => {
    const offset = Math.round(p.wanted - p.auto);
    if (k === 0 && !first) {
      out.push(p.room);
      before = offset;
      return;
    }
    const room = offset - before;
    before = offset;
    out.push(
      room !== 0 || (p.room !== undefined && !p.automatic) ? room : undefined
    );
    if (room < 0 && k > 0 && out[k - 1] === undefined) out[k - 1] = 0;
  });
  return out;
}

/**
 * The room to write on the parts of one row (lifelines in `nodes` order,
 * or messages in time order) so that each is drawn at `wanted` along the
 * row, given where the layout puts each with no room (`auto`): a number
 * to set, null to give back; parts whose room stays are left out. With
 * `first` the first part's room counts (a message's). `automatic` names a
 * part that gives its room back where it lands on its automatic place.
 */
export function rowRooms(
  row: readonly { id: Id; room?: number }[],
  auto: ReadonlyMap<Id, number>,
  wanted: ReadonlyMap<Id, number>,
  first: boolean,
  automatic?: Id
): Record<Id, number | null> {
  const parts: SpacedPart[] = [];
  for (const p of row) {
    const a = auto.get(p.id);
    if (a === undefined) return {};
    parts.push({
      auto: a,
      wanted: wanted.get(p.id) ?? a,
      room: p.room,
      automatic: p.id === automatic,
    });
  }
  const rooms = respace(parts, first);
  const out: Record<Id, number | null> = {};
  row.forEach((p, k) => {
    const r = rooms[k];
    if (r === p.room) return;
    out[p.id] = r === undefined ? null : r;
  });
  return out;
}
