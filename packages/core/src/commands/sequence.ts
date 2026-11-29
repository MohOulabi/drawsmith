/* Editing a sequence diagram by its order: a message added between two
   lifelines at a place in time, a message moved to another place in
   time, and a lifeline moved to another place among the lifelines. The
   places are counted within one diagram: the whole document when it is a
   sequence diagram, or one sequence region on a free canvas, whose
   messages and lifelines are counted among themselves.

   Every message index in the document (`messageRange`, `createAt`,
   `destroyAt`, a branch's `at`) follows its message through the ops
   (`ops/messages.ts`), so what a message carries with it is said once:
   a bar, a note or a fragment keeps the messages it covered, and a
   message is inside a range exactly when it lands after the range's
   first message and no later than its last. A message moved out of a
   fragment's span leaves the fragment, one moved into it joins it, and a
   bar or a note that covered only that message goes with it. */

import { isSequenceDoc } from '../model/backdrop';
import { placingRegion } from '../model/region';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';
import type { EdgeContent, Op } from '../ops/types';
import { isLocked, lookup } from './model';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** One sequence diagram of a document: the whole document (`region`
 *  null) or one sequence region, with its lifelines and messages in the
 *  order they are drawn in time and in `nodes`. */
export interface SequenceParts {
  /** The region, or null for a whole sequence document. */
  region: Id | null;
  /** Its lifelines, in `nodes` order. */
  lifelines: DiagramNode[];
  /** Its messages between two of its lifelines, in time order. */
  messages: DiagramEdge[];
}

/** The sequence diagram the element `id` of `doc` belongs to: a lifeline,
 *  a message, or anything pinned to a lifeline. Undefined when it is in
 *  none. */
export function sequenceOf(doc: DiagramDoc, id: Id): SequenceParts | undefined {
  const key = diagramKey(doc, id);
  if (key === undefined) return undefined;
  const lifelines = doc.nodes.filter(
    n => n.shape === 'lifeline' && diagramKey(doc, n.id) === key
  );
  const ids = new Set(lifelines.map(n => n.id));
  const messages = doc.edges.filter(
    e => e.variant === 'message' && ids.has(e.from) && ids.has(e.to)
  );
  return { region: key, lifelines, messages };
}

/** The region whose rule is `sequence` round `id`, null for a whole
 *  sequence document, undefined for neither. */
function diagramKey(doc: DiagramDoc, id: Id): Id | null | undefined {
  const found = lookup(doc, id);
  if (!found) return undefined;
  /* A message and a pinned node belong where their lifeline does. */
  const anchor =
    found.kind === 'edge'
      ? found.el.from
      : found.kind === 'node' && found.el.lifeline !== undefined
        ? found.el.lifeline
        : id;
  const region = placingRegion(doc, anchor);
  if (region)
    return region.rule === 'sequence' && region.group
      ? region.group.id
      : undefined;
  return isSequenceDoc(doc) ? null : undefined;
}

/** The place in `doc.edges` that puts a message at turn `index` among
 *  `messages`, the diagram's messages without the one being placed:
 *  before the message at that turn, or just after the last. Undefined:
 *  at the end of the list. */
function edgeSlot(
  edges: readonly DiagramEdge[],
  messages: readonly DiagramEdge[],
  index: number
): number | undefined {
  const next = messages[index];
  if (next) return edges.indexOf(next);
  const last = messages.at(-1);
  if (!last) return undefined;
  const at = edges.indexOf(last) + 1;
  return at < edges.length ? at : undefined;
}

/** A turn among `count`, whole and in range. */
function turn(index: number | undefined, count: number): number {
  if (index === undefined || !Number.isFinite(index)) return count;
  return Math.max(0, Math.min(count, Math.floor(index)));
}

/** Arguments of `addMessage`. */
export interface AddMessageArgs {
  /** The lifeline it is sent from. */
  from: Id;
  /** The lifeline it is sent to; the same as `from` for a self message. */
  to: Id;
  /** Its place in time among the messages of its diagram, from 0 (before
   *  the first) to their number (after the last). Absent: after the last. */
  index?: number;
  /** The edge's other fields (label, `messageType`, style). Absent
   *  `messageType`: the format's default, a synchronous call. */
  edge?: Omit<EdgeContent, 'from' | 'to' | 'variant'>;
}

/**
 * Adds a message between two lifelines of one sequence diagram, at a
 * place in time, and selects it. A bar, a note or a fragment takes it in
 * when it lands after the range's first message and no later than its
 * last. Nothing happens unless both are lifelines of the same diagram
 * (the whole document, or one sequence region), or when either is locked
 * (`lockedBy`).
 */
export const addMessage: Command<AddMessageArgs> = (ctx, args) => {
  const { from, to } = args;
  const seq = sequenceOf(ctx.doc, from);
  const has = (id: Id) => seq?.lifelines.some(n => n.id === id) === true;
  if (!seq || !has(from) || !has(to)) return NOTHING;
  if (isLocked(ctx, from) || isLocked(ctx, to)) return NOTHING;
  const edge: Omit<EdgeContent, 'from' | 'to'> = {
    ...args.edge,
    variant: 'message',
  };
  edge.id ??= ctx.newId('edge');
  const at = edgeSlot(
    ctx.doc.edges,
    seq.messages,
    turn(args.index, seq.messages.length)
  );
  const op: Op = { op: 'connect', from, to, edge };
  if (at !== undefined) op.at = at;
  return { ops: [op], select: [edge.id] };
};

/** Arguments of `moveMessage`. */
export interface MoveMessageArgs {
  /** The message. */
  id: Id;
  /** Its new place in time among the messages of its diagram, counted
   *  without it: 0 is first, their number less one is last. */
  index: number;
}

/**
 * Moves a message to another place in time within its diagram, as one
 * step. Bars, notes and fragments keep the messages they covered, so the
 * message is inside a range exactly when it lands after the range's
 * first message and no later than its last; one that covered only this
 * message goes with it. Nothing happens for a locked message or one at
 * that place already.
 */
export const moveMessage: Command<MoveMessageArgs> = (ctx, { id, index }) => {
  const found = lookup(ctx.doc, id);
  if (found?.kind !== 'edge' || found.el.variant !== 'message') return NOTHING;
  const seq = sequenceOf(ctx.doc, id);
  if (!seq || isLocked(ctx, id)) return NOTHING;
  const now = seq.messages.indexOf(found.el);
  if (now < 0) return NOTHING;
  const others = seq.messages.filter(e => e !== found.el);
  const want = turn(index, others.length);
  if (want === now) return NOTHING;
  const rest = ctx.doc.edges.filter(e => e !== found.el);
  const at = edgeSlot(rest, others, want) ?? rest.length;
  return { ops: [{ op: 'reorder', id, to: at }] };
};

/** Arguments of `moveLifeline`. */
export interface MoveLifelineArgs {
  /** The lifeline. */
  id: Id;
  /** Its new place among the lifelines of its diagram in `nodes` order,
   *  counted without it: left to right as drawn, or right to left for a
   *  diagram drawn `RL`. */
  index: number;
}

/**
 * Moves a lifeline to another place among the lifelines of its diagram,
 * as one step. Its messages, bars and notes go with it, and nothing else
 * changes. Nothing happens for a locked lifeline or one at that place
 * already.
 */
export const moveLifeline: Command<MoveLifelineArgs> = (ctx, { id, index }) => {
  const found = lookup(ctx.doc, id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return NOTHING;
  const seq = sequenceOf(ctx.doc, id);
  if (!seq || isLocked(ctx, id)) return NOTHING;
  const now = seq.lifelines.indexOf(found.el);
  const others = seq.lifelines.filter(n => n !== found.el);
  const want = turn(index, others.length);
  if (now < 0 || want === now) return NOTHING;
  const rest = ctx.doc.nodes.filter(n => n !== found.el);
  const next = others[want];
  const last = others.at(-1);
  const at = next
    ? rest.indexOf(next)
    : last
      ? rest.indexOf(last) + 1
      : rest.length;
  return { ops: [{ op: 'reorder', id, to: at }] };
};
