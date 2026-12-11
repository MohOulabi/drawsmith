/* Lifelines of a sequence diagram edited together, and where a lifeline
   starts and ends in time. Selected lifelines are spaced evenly or their
   headers put on one row (several moved at once are `moveLifeline`'s
   `others`); and a
   lifeline is made to start at the message that creates it, or to end
   with a cross at the message that destroys it. Places stay the
   layout's: these write `room`, `drop`, `createAt` and `destroyAt`. */

import type { Kind } from '../kinds/kind';
import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import type { Op } from '../ops/types';
import { isLocked, lookup, targets } from './model';
import { type SequenceParts, sequenceOf } from './sequence';
import { dropOp, rightToLeft, roomOps, rowRooms } from './sequence-space';
import { indexOfMessage } from './sequence-turns';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** The lifelines of one diagram among `ids`, with that diagram. */
function lifelinesIn(
  doc: DiagramDoc,
  ids: readonly Id[],
  kinds: readonly Kind[] | undefined
): { seq: SequenceParts; nodes: DiagramNode[] } | null {
  let seq: SequenceParts | undefined;
  const nodes: DiagramNode[] = [];
  for (const id of ids) {
    const found = lookup(doc, id);
    if (found?.kind !== 'node' || found.el.shape !== 'lifeline') continue;
    const of = sequenceOf(doc, id, kinds);
    if (!of) continue;
    seq ??= of;
    if (of.region === seq.region && !nodes.includes(found.el))
      nodes.push(found.el);
  }
  return seq ? { seq, nodes } : null;
}

/**
 * Where the layout would put each lifeline of `seq` with no room given to
 * any, along the row, from where each tail is drawn (`stems`, by id), in
 * drawing order (so right to left is counted backwards): each tail less
 * the room that counts up to it. A lifeline's room below none counts only
 * after one that holds room, and the first lifeline's never does.
 * Undefined when a tail is not given.
 */
function autoPlaces(
  doc: DiagramDoc,
  seq: SequenceParts,
  stems: Readonly<Record<Id, number>>
): Map<Id, number> | undefined {
  const sign = rightToLeft(doc, seq) ? -1 : 1;
  const out = new Map<Id, number>();
  let sum = 0;
  let before: number | undefined;
  for (const [k, l] of seq.lifelines.entries()) {
    const x = stems[l.id];
    if (x === undefined || !Number.isFinite(x)) return undefined;
    const r = l.room;
    if (k > 0 && r !== undefined && (r >= 0 || before !== undefined)) sum += r;
    before = k > 0 ? r : undefined;
    out.set(l.id, sign * x - sum);
  }
  return out;
}

/** Arguments of `spaceLifelines`. */
export interface SpaceLifelinesArgs {
  /** The lifelines, of one diagram: three or more. Absent: the
   *  selection. */
  ids?: readonly Id[];
  /** Where each lifeline of their diagram has its tail across, as drawn,
   *  by id. */
  stems: Readonly<Record<Id, number>>;
}

/**
 * Spaces lifelines of one diagram evenly between the first and the last
 * of them: the tails of those between take equal gaps, and every other
 * lifeline stays where it is drawn. Writes `room`. Governed by `move`.
 * Locked lifelines stay; nothing happens with fewer than three free to
 * space, or a tail not given. `distribute` across with lifelines selected
 * runs it, which is the way to call it. @internal
 */
export const spaceLifelines: Command<SpaceLifelinesArgs> = (ctx, args) => {
  const found = lifelinesIn(ctx.doc, targets(ctx, args.ids), ctx.kinds);
  if (!found) return NOTHING;
  const { seq } = found;
  const chosen = seq.lifelines.filter(l => found.nodes.includes(l));
  if (chosen.length < 3) return NOTHING;
  const auto = autoPlaces(ctx.doc, seq, args.stems);
  if (!auto) return NOTHING;
  const sign = rightToLeft(ctx.doc, seq) ? -1 : 1;
  const wanted = new Map<Id, number>();
  for (const l of seq.lifelines)
    wanted.set(l.id, sign * (args.stems[l.id] as number));
  const first = wanted.get((chosen[0] as DiagramNode).id) as number;
  const last = wanted.get((chosen.at(-1) as DiagramNode).id) as number;
  const gap = (last - first) / (chosen.length - 1);
  chosen.forEach((l, k) => {
    if (!isLocked(ctx, l.id)) wanted.set(l.id, first + gap * k);
  });
  const rooms = rowRooms(seq.lifelines, auto, wanted, false);
  const ops = roomOps(seq.lifelines, rooms);
  return ops.length > 0 ? { ops } : NOTHING;
};

/**
 * Puts the headers of lifelines of one diagram on one row: that of the
 * highest of them. A lifeline a message creates is left out, its header
 * being drawn at that message. Writes `drop`. Governed by `move`. Locked
 * lifelines stay; nothing happens with fewer than two. `align` to `top`
 * with lifelines selected runs it, which is the way to call it.
 * @internal
 */
export const alignLifelineTops: Command<{ ids?: readonly Id[] }> = (
  ctx,
  args
) => {
  const found = lifelinesIn(ctx.doc, targets(ctx, args.ids), ctx.kinds);
  const heads = (found?.nodes ?? []).filter(
    n => n.createAt === undefined && !isLocked(ctx, n.id)
  );
  if (heads.length < 2) return NOTHING;
  const top = Math.min(...heads.map(n => n.drop ?? 0));
  const ops: Op[] = [];
  for (const n of heads) {
    const op = dropOp(n, top);
    if (op) ops.push(op);
  }
  return { ops };
};

/** The messages of `seq` that start or end on lifeline `id`, as document
 *  indices in time order. */
function messagesOn(doc: DiagramDoc, seq: SequenceParts, id: Id): number[] {
  return seq.messages
    .filter(m => m.from === id || m.to === id)
    .map(m => indexOfMessage(doc, m.id));
}

/** Arguments of `setCreatedBy` and `setDestroyedBy`. */
export interface LifelineMessageArgs {
  /** The lifeline. */
  id: Id;
  /** The message, of its diagram; null for none. */
  message: Id | null;
}

/** The lifeline `id` and message `message` of one diagram, or undefined. */
function pair(
  doc: DiagramDoc,
  id: Id,
  message: Id,
  kinds: readonly Kind[] | undefined
): { node: DiagramNode; seq: SequenceParts; at: number } | undefined {
  const found = lookup(doc, id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return;
  const seq = sequenceOf(doc, id, kinds);
  const m = seq?.messages.find(e => e.id === message);
  if (!seq || !m) return;
  return { node: found.el, seq, at: indexOfMessage(doc, message) };
}

/**
 * Makes a lifeline start at the message that creates it: its header is
 * drawn there, not on the top row. The message must arrive at it from
 * another lifeline, and none of its messages may come before. Null makes
 * it present from the start again. Governed by `connect`. Nothing happens
 * for a locked lifeline.
 */
export const setCreatedBy: Command<LifelineMessageArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return NOTHING;
  if (isLocked(ctx, args.id)) return NOTHING;
  if (args.message === null)
    return found.el.createAt === undefined
      ? NOTHING
      : { ops: [{ op: 'update', id: args.id, unset: ['createAt'] }] };
  const p = pair(ctx.doc, args.id, args.message, ctx.kinds);
  const m = p && lookup(ctx.doc, args.message);
  if (!p || m?.kind !== 'edge') return NOTHING;
  if (m.el.to !== args.id || m.el.from === args.id) return NOTHING;
  if (messagesOn(ctx.doc, p.seq, args.id).some(k => k < p.at)) return NOTHING;
  if (found.el.createAt === p.at) return NOTHING;
  return { ops: [{ op: 'update', id: args.id, set: { createAt: p.at } }] };
};

/**
 * Ends a lifeline with a cross at the message that destroys it: one of
 * its own messages, and none of them after it. Null takes the cross away.
 * Governed by `connect`. Nothing happens for a locked lifeline.
 */
export const setDestroyedBy: Command<LifelineMessageArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return NOTHING;
  if (isLocked(ctx, args.id)) return NOTHING;
  if (args.message === null)
    return found.el.destroyAt === undefined
      ? NOTHING
      : { ops: [{ op: 'update', id: args.id, unset: ['destroyAt'] }] };
  const p = pair(ctx.doc, args.id, args.message, ctx.kinds);
  if (!p) return NOTHING;
  const on = messagesOn(ctx.doc, p.seq, args.id);
  if (!on.includes(p.at) || on.some(k => k > p.at)) return NOTHING;
  if (found.el.destroyAt === p.at) return NOTHING;
  return { ops: [{ op: 'update', id: args.id, set: { destroyAt: p.at } }] };
};
