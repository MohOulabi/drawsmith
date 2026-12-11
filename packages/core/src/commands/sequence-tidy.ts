/* Tidy up for a sequence diagram: the spacing a person gave is kept, and
   only what is nearly right or in the way is put right. A row or a column
   pulled closer than its words allow is given back the least room that
   clears them; a room so small it cannot be seen is given back; headers
   nearly on one row are put on one row, and on the top row when they are
   nearly there; a header that has come down past the first message on its
   lifeline is raised above it. Order, what each part is pinned to, sizes
   and locked parts are kept, and a second run changes nothing. */

import { LABEL_MARGIN, ROW_GAP } from '../layout/sequence/metrics';
import type { DiagramNode, Id } from '../model/types';
import type { Op } from '../ops/types';
import type { DrawnBoxes } from './boxes';
import { isLocked, lookup, targets } from './model';
import { type SequenceParts, sequenceOf } from './sequence';
import type { Command, CommandContext } from './types';

/** How near, in canvas units, two headers, a header and the top row, or a
 *  room and none are to count as the same. */
const NEAR = 4;
/** How far above the first message on its lifeline a header is kept. */
const HEADER_CLEAR = 8;
/** How much closer than the layout's spacing a lifeline not named in
 *  `slack` may stand: the margins the layout leaves round a message's
 *  words, so no word is crossed. */
const LIFELINE_SLACK = 2 * LABEL_MARGIN;
/** The same for a message: the gap the layout leaves below each row. */
const MESSAGE_SLACK = ROW_GAP;

/** Arguments of `tidySequence`. */
export interface TidySequenceArgs {
  /** The lifelines and messages to tidy. Absent: every lifeline and
   *  message of every sequence diagram in the document. */
  ids?: readonly Id[];
  /** How much closer than the layout's own spacing each lifeline or
   *  message may stand to the one before it before its words are crossed,
   *  by id, as the layout measured them. A part not named may stand
   *  closer by the room the layout leaves round words: 28 for a lifeline
   *  (a message label's margins), 14 for a message (the gap below a
   *  row). */
  slack?: Readonly<Record<Id, number>>;
  /** The headers of the lifelines as drawn, by id. With `lines`, a header
   *  below the first message on its lifeline is raised above it. */
  boxes?: DrawnBoxes;
  /** The line of each message as drawn, its height, by id. */
  lines?: Readonly<Record<Id, number>>;
}

/** The room each part of one row should hold, from the rooms it holds: in
 *  order, the first counting only with `first`. Undefined gives it back. */
function tidyRow(
  row: readonly { id: Id; room?: number }[],
  first: boolean,
  free: (id: Id) => boolean,
  slack: Readonly<Record<Id, number>>,
  fallback: number
): Map<Id, number | undefined> {
  const out = new Map<Id, number | undefined>();
  const rooms = row.map(p => p.room);
  row.forEach((p, k) => {
    const r = rooms[k];
    if (r === undefined || !free(p.id) || (k === 0 && !first)) return;
    const least = -Math.max(0, slack[p.id] ?? fallback);
    if (r < least) rooms[k] = least;
  });
  // A room that cannot be seen goes, unless the part after it needs it to
  // stand closer than the layout's spacing. From the last part back, so
  // what follows each part is settled before it is read.
  for (let k = row.length - 1; k >= 0; k--) {
    const r = rooms[k];
    const p = row[k] as { id: Id };
    if (r === undefined || !free(p.id) || (k === 0 && !first)) continue;
    const next = rooms[k + 1];
    if (Math.abs(r) <= NEAR && !(next !== undefined && next < 0))
      rooms[k] = undefined;
  }
  row.forEach((p, k) => {
    if (rooms[k] !== p.room) out.set(p.id, rooms[k]);
  });
  return out;
}

/** The drop each header should hold: drops within `NEAR` of one another
 *  take the highest of them, and those within `NEAR` of the top row none;
 *  then a header that comes down past the first message on its lifeline,
 *  as drawn, is raised above it. Undefined gives the drop back. */
function tidyHeaders(
  seq: SequenceParts,
  heads: readonly DiagramNode[],
  args: TidySequenceArgs
): Map<Id, number | undefined> {
  const out = new Map<Id, number | undefined>();
  const drops = new Map<Id, number>();
  for (const n of heads) drops.set(n.id, n.drop ?? 0);
  const sorted = [...heads].sort(
    (a, b) => (drops.get(a.id) as number) - (drops.get(b.id) as number)
  );
  let lead: number | null = null;
  let last: number | null = null;
  for (const n of sorted) {
    const d = drops.get(n.id) as number;
    if (last === null || d - last > NEAR) lead = d;
    last = d;
    drops.set(n.id, Math.abs(lead as number) <= NEAR ? 0 : (lead as number));
  }
  const boxes = args.boxes;
  const lines = args.lines;
  if (boxes && lines)
    for (const n of heads) {
      const b = boxes[n.id];
      if (!b) continue;
      let high = Number.POSITIVE_INFINITY;
      for (const m of seq.messages) {
        const y = lines[m.id];
        if ((m.from === n.id || m.to === n.id) && y !== undefined)
          high = Math.min(high, y);
      }
      const d = drops.get(n.id) as number;
      // Where its header's bottom stands with the drop it now has.
      const bottom = b.y + b.h - (n.drop ?? 0) + d;
      const over = bottom + HEADER_CLEAR - high;
      if (over > 0) drops.set(n.id, Math.max(0, Math.floor(d - over)));
    }
  for (const n of heads) {
    const d = Math.round(drops.get(n.id) as number);
    const want = d === 0 ? undefined : d;
    if (want !== n.drop) out.set(n.id, want);
  }
  return out;
}

/**
 * Tidies the spacing of sequence diagrams, keeping what a person set (see
 * the head of this file): the whole of every one, or the lifelines and
 * messages `ids` names. Governed by `move`. Locked parts keep their room
 * and drop. A diagram already tidy gives no change. Tidy up (`tidy`,
 * `tidySelection`) runs it on the sequence diagrams it reaches, which is
 * the way to call it. @internal
 */
export const tidySequence: Command<TidySequenceArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const chosen = args.ids ? new Set(targets(ctx, args.ids)) : null;
  const slack = args.slack ?? {};
  const free = (id: Id) =>
    (chosen === null || chosen.has(id)) && !isLocked(ctx, id);
  const seen = new Set<Id | null>();
  const ops: Op[] = [];
  const write = (changes: Map<Id, number | undefined>, field: string) => {
    for (const [id, v] of changes)
      ops.push(
        v === undefined
          ? { op: 'update', id, unset: [field] }
          : { op: 'update', id, set: { [field]: v } }
      );
  };
  const anchors = chosen
    ? [...chosen]
    : doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id);
  for (const id of anchors) {
    if (!lookup(doc, id)) continue;
    const seq = sequenceOf(doc, id, ctx.kinds);
    if (!seq || seen.has(seq.region)) continue;
    seen.add(seq.region);
    write(tidyRow(seq.lifelines, false, free, slack, LIFELINE_SLACK), 'room');
    write(tidyRow(seq.messages, true, free, slack, MESSAGE_SLACK), 'room');
    const heads = seq.lifelines.filter(
      n => n.createAt === undefined && free(n.id)
    );
    write(tidyHeaders(seq, heads, args), 'drop');
  }
  return { ops };
};

/** Whether any lifeline or message of a sequence diagram that may move
 *  holds spacing a person gave (`room`, or a header's `drop`): within
 *  `reach` when given. For a control to say whether Tidy up is enabled.
 *  @internal */
export function holdsSpacing(
  ctx: CommandContext,
  reach: ReadonlySet<Id> | null
): boolean {
  const mine = (id: Id) =>
    (reach === null || reach.has(id)) && !isLocked(ctx, id);
  const seen = new Set<Id | null>();
  for (const n of ctx.doc.nodes) {
    if (n.shape !== 'lifeline') continue;
    const seq = sequenceOf(ctx.doc, n.id, ctx.kinds);
    if (!seq || seen.has(seq.region)) continue;
    seen.add(seq.region);
    if (
      seq.lifelines.some(
        l => (l.room !== undefined || l.drop !== undefined) && mine(l.id)
      ) ||
      seq.messages.some(m => m.room !== undefined && mine(m.id))
    )
      return true;
  }
  return false;
}
