/* A sequence diagram that holds a place for every lifeline and message
   (an older document, or one written with `x` and `y`) turned into one
   spaced by room, so it can be edited by hand: the places go, and each
   part is given the room and drop that draw it where it is drawn now.
   The layout is not run here: the caller lays the diagram out with no
   places and says where each part lands (`auto`, `autoLines`). */

import type { Kind } from '../kinds/kind';
import type { DiagramDoc, Id } from '../model/types';
import type { Op } from '../ops/types';
import { lookup } from './model';
import { sequenceOf } from './sequence';
import { rightToLeft, rowRooms } from './sequence-space';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `keepDrawnSpacing`. */
export interface KeepDrawnSpacingArgs {
  /** A lifeline or a message of the diagram, or the region that holds
   *  it. */
  id: Id;
  /** Where each lifeline's tail is drawn now, across, by id. */
  stems: Readonly<Record<Id, number>>;
  /** Where the layout puts each lifeline's tail when no lifeline or
   *  message holds a place, a room or a drop, across, by id. */
  auto: Readonly<Record<Id, number>>;
  /** How far below the top row each lifeline's header is drawn now, by
   *  id. A lifeline not named, or a lifeline a message creates, keeps its
   *  header on the row. */
  drops?: Readonly<Record<Id, number>>;
  /** Where each message's line is drawn now, down, by id. */
  lines?: Readonly<Record<Id, number>>;
  /** Where the layout puts each message's line once the lifelines hold
   *  the room and drop this command gives them, with no message holding
   *  a place or a room, down, by id. With `lines`, each message is given
   *  the room that keeps it where it is drawn. Without, the messages are
   *  given back to the layout. */
  autoLines?: Readonly<Record<Id, number>>;
}

/** Whether every lifeline of the diagram holds a place, and every
 *  message drawn holds its height. */
function placed(
  doc: DiagramDoc,
  id: Id,
  kinds: readonly Kind[] | undefined
): boolean {
  const seq = sequenceOf(doc, id, kinds);
  return (
    seq !== undefined &&
    seq.lifelines.length > 0 &&
    seq.lifelines.every(l => l.x !== undefined && l.y !== undefined) &&
    seq.messages.every(m => m.hidden || m.y !== undefined)
  );
}

/** A lifeline of the region `id`, or `id` itself when it is no region. */
function anchorOf(doc: DiagramDoc, id: Id): Id {
  if (lookup(doc, id)?.kind !== 'group') return id;
  return (
    doc.nodes.find(n => n.group === id && n.shape === 'lifeline')?.id ?? id
  );
}

/**
 * Turns a sequence diagram whose every lifeline and message holds a place
 * (`x` and `y`, a message's `y`) into one spaced by room, keeping it as it
 * is drawn: the places go, each lifeline is given the room and the drop,
 * and each message the room, that draw it where `stems`, `drops` and
 * `lines` say it is drawn, from where the layout puts each with none
 * (`auto`, `autoLines`). Run first in a drag, it lets the parts be moved by
 * hand as one step with the move. Governed by `move`. Nothing happens for
 * a diagram that does not hold every place, or when a lifeline's tail is
 * not given.
 */
export const keepDrawnSpacing: Command<KeepDrawnSpacingArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const anchor = anchorOf(doc, args.id);
  if (!placed(doc, anchor, ctx.kinds)) return NOTHING;
  const seq = sequenceOf(doc, anchor, ctx.kinds);
  if (!seq) return NOTHING;
  const sign = rightToLeft(doc, seq) ? -1 : 1;
  const auto = new Map<Id, number>();
  const wanted = new Map<Id, number>();
  for (const l of seq.lifelines) {
    const a = args.auto[l.id];
    const s = args.stems[l.id];
    if (!Number.isFinite(a) || !Number.isFinite(s)) return NOTHING;
    auto.set(l.id, sign * (a as number));
    wanted.set(l.id, sign * (s as number));
  }
  // The rooms are worked out from a row that holds none.
  const rooms = rowRooms(
    seq.lifelines.map(l => ({ id: l.id })),
    auto,
    wanted,
    false
  );
  const ops: Op[] = [];
  for (const l of seq.lifelines) {
    const set: Record<string, number> = {};
    const room = rooms[l.id];
    if (typeof room === 'number') set.room = room;
    const drop = Math.round(args.drops?.[l.id] ?? 0);
    if (Number.isFinite(drop) && drop > 0 && l.createAt === undefined)
      set.drop = drop;
    const unset = ['x', 'y'];
    if (l.room !== undefined && set.room === undefined) unset.push('room');
    if (l.drop !== undefined && set.drop === undefined) unset.push('drop');
    ops.push({
      op: 'update',
      id: l.id,
      unset,
      ...(Object.keys(set).length > 0 ? { set } : {}),
    });
  }
  const lines = new Map<Id, number>();
  const autoLines = new Map<Id, number>();
  for (const m of seq.messages) {
    const y = args.lines?.[m.id];
    const a = args.autoLines?.[m.id];
    if (Number.isFinite(y) && Number.isFinite(a)) {
      lines.set(m.id, y as number);
      autoLines.set(m.id, a as number);
    }
  }
  const shown = seq.messages.filter(m => lines.has(m.id));
  const kept = rowRooms(
    shown.map(m => ({ id: m.id })),
    autoLines,
    lines,
    true
  );
  for (const m of seq.messages) {
    const room = kept[m.id];
    const unset: string[] = [];
    if (m.y !== undefined) unset.push('y');
    if (m.room !== undefined && typeof room !== 'number') unset.push('room');
    if (unset.length === 0 && typeof room !== 'number') continue;
    ops.push({
      op: 'update',
      id: m.id,
      ...(unset.length > 0 ? { unset } : {}),
      ...(typeof room === 'number' ? { set: { room } } : {}),
    });
  }
  return { ops };
};
