/* The parts of a sequence diagram pinned to a lifeline and to its
   messages: activation bars and notes, added, moved and resized by the
   messages they cover. Where each is drawn is the layout's; a command
   writes only what it is pinned to (`lifeline`, `lifelineTo`,
   `noteSide`) and which messages it covers (`messageRange`), named by
   message id and written as the document counts messages. */

import type { Kind } from '../kinds/kind';
import type {
  DiagramDoc,
  DiagramNode,
  Id,
  MessageRange,
  NoteSide,
} from '../model/types';
import type { NodeContent } from '../ops/types';
import { isLocked, lookup } from './model';
import { type SequenceParts, sequenceOf } from './sequence';
import {
  changeOp,
  clampTurn,
  indexAt,
  indexOfMessage,
  turnAt,
  turnsOf,
} from './sequence-turns';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** A lifeline of a sequence diagram, with its diagram. */
function lifelineOf(
  doc: DiagramDoc,
  id: Id,
  kinds: readonly Kind[] | undefined
): { node: DiagramNode; seq: SequenceParts } | undefined {
  const found = lookup(doc, id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return;
  const seq = sequenceOf(doc, id, kinds);
  return seq ? { node: found.el, seq } : undefined;
}

/** The turn of message `id` among the messages of `seq`, or -1 when it is
 *  not one of them. */
function turnOf(doc: DiagramDoc, seq: SequenceParts, id: Id): number {
  if (!seq.messages.some(m => m.id === id)) return -1;
  return turnAt(turnsOf(doc, seq), indexOfMessage(doc, id));
}

/** A part of `shape` pinned to a lifeline (an activation bar when `shape`
 *  is `rect`), with its diagram. */
function pinnedOf(
  doc: DiagramDoc,
  id: Id,
  shape: 'rect' | 'note',
  kinds: readonly Kind[] | undefined
): { node: DiagramNode; seq: SequenceParts } | undefined {
  const found = lookup(doc, id);
  if (found?.kind !== 'node') return;
  const n = found.el;
  if (n.lifeline === undefined || !n.messageRange) return;
  if (shape === 'note' ? n.shape !== 'note' : isNoteOrFragment(n)) return;
  const seq = sequenceOf(doc, n.lifeline, kinds);
  return seq ? { node: n, seq } : undefined;
}

function isNoteOrFragment(n: DiagramNode): boolean {
  return n.shape === 'note' || n.shape === 'fragment';
}

/** The group a new part of `seq` joins: its region, if it is one. */
function home(seq: SequenceParts): { group?: Id } {
  return seq.region === null ? {} : { group: seq.region };
}

// Activation bars.

/** Arguments of `addActivation`. */
export interface AddActivationArgs {
  /** The lifeline it is drawn on. */
  lifeline: Id;
  /** The message it starts at, a message of the lifeline's diagram. */
  from: Id;
  /** The message it ends at. Absent: the one it starts at. */
  to?: Id;
  /** Its id. Absent: a new one. */
  id?: Id;
}

/**
 * Adds an activation bar on a lifeline, from one message of its diagram
 * to another (in either order), and selects it. Nothing happens unless
 * both are messages of the lifeline's diagram, or when the lifeline is
 * locked.
 */
export const addActivation: Command<AddActivationArgs> = (ctx, args) => {
  const line = lifelineOf(ctx.doc, args.lifeline, ctx.kinds);
  if (!line || isLocked(ctx, args.lifeline)) return NOTHING;
  const a = indexIn(ctx.doc, line.seq, args.from);
  const b = indexIn(ctx.doc, line.seq, args.to ?? args.from);
  if (a < 0 || b < 0) return NOTHING;
  const id = args.id ?? ctx.newId('node');
  const node: NodeContent = {
    id,
    label: '',
    shape: 'rect',
    lifeline: args.lifeline,
    messageRange: { from: Math.min(a, b), to: Math.max(a, b) },
    ...home(line.seq),
  };
  return { ops: [{ op: 'add', node }], select: [id] };
};

/** The document index of message `id` when it is a message of `seq`, else
 *  -1. */
function indexIn(doc: DiagramDoc, seq: SequenceParts, id: Id): number {
  return seq.messages.some(m => m.id === id) ? indexOfMessage(doc, id) : -1;
}

/** Arguments of `moveActivation`. */
export interface MoveActivationArgs {
  /** The activation bar. */
  id: Id;
  /** The lifeline it moves to, of the same diagram. Absent: it stays on
   *  its own. */
  lifeline?: Id;
  /** The message it now starts at. It keeps as many messages of its
   *  diagram as it covered, or as many as there are after that one.
   *  Absent: it covers the same messages. */
  from?: Id;
}

/**
 * Moves an activation bar to another lifeline of its diagram, or along
 * its messages keeping how many it covers, or both. Governed by `move`.
 * Nothing happens for a locked bar, a locked lifeline to move to, or a
 * lifeline or message of another diagram.
 */
export const moveActivation: Command<MoveActivationArgs> = (ctx, args) => {
  const bar = pinnedOf(ctx.doc, args.id, 'rect', ctx.kinds);
  if (!bar || isLocked(ctx, args.id)) return NOTHING;
  const set: Record<string, unknown> = {};
  if (args.lifeline !== undefined && args.lifeline !== bar.node.lifeline) {
    const to = lifelineOf(ctx.doc, args.lifeline, ctx.kinds);
    if (!to || to.seq.region !== bar.seq.region) return NOTHING;
    if (isLocked(ctx, args.lifeline)) return NOTHING;
    set.lifeline = args.lifeline;
  }
  if (args.from !== undefined) {
    const range = slid(ctx.doc, bar.seq, bar.node.messageRange, args.from);
    if (!range) return NOTHING;
    set.messageRange = range;
  }
  const op = changeOp(bar.node, set);
  return op ? { ops: [op] } : NOTHING;
};

/** `range` slid so that it starts at message `from` of `seq`, covering as
 *  many of its messages as before, or as many as there are after `from`. */
function slid(
  doc: DiagramDoc,
  seq: SequenceParts,
  range: MessageRange | undefined,
  from: Id
): MessageRange | null {
  const turns = turnsOf(doc, seq);
  const start = turnOf(doc, seq, from);
  if (!range || start < 0) return null;
  const span = Math.max(0, turnAt(turns, range.to) - turnAt(turns, range.from));
  const end = Math.min(turns.length - 1, start + span);
  return { from: indexAt(turns, start), to: indexAt(turns, end) };
}

/** Arguments of `resizeActivation`. */
export interface ResizeActivationArgs {
  /** The activation bar. */
  id: Id;
  /** The message its top end moves to. Absent: it stays. */
  from?: Id;
  /** The message its bottom end moves to. Absent: it stays. */
  to?: Id;
}

/**
 * Moves one end of an activation bar, or both, to another message of its
 * diagram. An end taken past the other stops at it. Governed by
 * `resize`. Nothing happens for a locked bar or a message of another
 * diagram.
 */
export const resizeActivation: Command<ResizeActivationArgs> = (ctx, args) => {
  const bar = pinnedOf(ctx.doc, args.id, 'rect', ctx.kinds);
  const r = bar?.node.messageRange;
  if (!bar || !r || isLocked(ctx, args.id)) return NOTHING;
  const range = ends(ctx.doc, bar.seq, r, args.from, args.to);
  if (!range) return NOTHING;
  const op = changeOp(bar.node, { messageRange: range });
  return op ? { ops: [op] } : NOTHING;
};

/** `range` with its first message moved to `from` and its last to `to`,
 *  each a message of `seq`; a moved end that would pass the other stops
 *  at it. Null when either names no message of `seq`. @internal */
export function ends(
  doc: DiagramDoc,
  seq: SequenceParts,
  range: MessageRange,
  from: Id | undefined,
  to: Id | undefined
): MessageRange | null {
  let a = range.from;
  let b = range.to;
  if (from !== undefined) {
    a = indexIn(doc, seq, from);
    if (a < 0) return null;
  }
  if (to !== undefined) {
    b = indexIn(doc, seq, to);
    if (b < 0) return null;
  }
  if (a > b) {
    // The end that moved stops at the one that stayed.
    if (to !== undefined && from === undefined) b = a;
    else a = b;
  }
  return { from: a, to: b };
}

// Notes.

/** Arguments of `addNote`. */
export interface AddNoteArgs {
  /** The lifeline it is on, or beside. */
  lifeline: Id;
  /** A second lifeline of the same diagram: the note stretches over both
   *  and every lifeline between them. Absent: over `lifeline` alone. */
  lifelineTo?: Id;
  /** Beside `lifeline` on this side, when it has no `lifelineTo`. Absent:
   *  over it. */
  side?: NoteSide;
  /** Its place in time among the messages of its diagram: before the
   *  message at this turn, from 0 (before the first) to their number
   *  (after the last). Absent: after the last. */
  index?: number;
  /** Which fragments it is in when it stands at the edge of one: those of
   *  the message before it, or after it. Absent: before, as a reader of
   *  Mermaid places a note written after a message. */
  joins?: 'before' | 'after';
  /** Its words. Absent: none. */
  label?: string;
  /** Its id. Absent: a new one. */
  id?: Id;
}

/** The range that puts a note of `seq` before the message at turn
 *  `index`, in the fragments of the message `joins` names. */
function noteRange(
  doc: DiagramDoc,
  seq: SequenceParts,
  index: number | undefined,
  joins: 'before' | 'after' | undefined
): MessageRange {
  const turns = turnsOf(doc, seq);
  const t = clampTurn(index ?? turns.length, 0, turns.length);
  const to = indexAt(turns, t);
  const from = t > 0 && joins !== 'after' ? indexAt(turns, t - 1) : to;
  return { from, to };
}

/** The fields that pin a note to `lifeline`, `lifelineTo` and `side`, or
 *  null when the second lifeline is not of the first one's diagram or is
 *  the same lifeline. */
function notePins(
  seq: SequenceParts,
  lifeline: Id,
  lifelineTo: Id | null | undefined,
  side: NoteSide | null | undefined
): { set: Record<string, unknown>; unset: string[] } | null {
  const set: Record<string, unknown> = { lifeline };
  const unset: string[] = [];
  if (lifelineTo !== undefined && lifelineTo !== null) {
    if (lifelineTo === lifeline) return null;
    if (!seq.lifelines.some(l => l.id === lifelineTo)) return null;
    set.lifelineTo = lifelineTo;
    unset.push('noteSide');
    return { set, unset };
  }
  if (lifelineTo === null) unset.push('lifelineTo');
  if (side === null) unset.push('noteSide');
  else if (side === 'left' || side === 'right') set.noteSide = side;
  return { set, unset };
}

/**
 * Adds a note over a lifeline, beside it, or over it and a second one, at
 * a place in time among the messages of its diagram, and selects it.
 * Nothing happens unless the lifelines are of one diagram, or when the
 * lifeline is locked.
 */
export const addNote: Command<AddNoteArgs> = (ctx, args) => {
  const line = lifelineOf(ctx.doc, args.lifeline, ctx.kinds);
  if (!line || isLocked(ctx, args.lifeline)) return NOTHING;
  const pins = notePins(
    line.seq,
    args.lifeline,
    args.lifelineTo,
    args.lifelineTo === undefined ? args.side : undefined
  );
  if (!pins) return NOTHING;
  const id = args.id ?? ctx.newId('node');
  const node: NodeContent = {
    id,
    label: args.label ?? '',
    shape: 'note',
    ...pins.set,
    messageRange: noteRange(ctx.doc, line.seq, args.index, args.joins),
    ...home(line.seq),
  };
  return { ops: [{ op: 'add', node }], select: [id] };
};

/** Arguments of `moveNote`. */
export interface MoveNoteArgs {
  /** The note. */
  id: Id;
  /** The lifeline it is moved onto or beside. Absent: its own. */
  lifeline?: Id;
  /** A second lifeline it stretches to; null takes it back to one.
   *  Absent: as it is. */
  lifelineTo?: Id | null;
  /** The side of its lifeline it sits beside; null puts it over the
   *  lifeline. Absent: as it is. Not read with a second lifeline. */
  side?: NoteSide | null;
  /** Its place in time among the messages of its diagram, as
   *  `AddNoteArgs.index`. Absent: it stays. */
  index?: number;
  /** As `AddNoteArgs.joins`, read with `index`. */
  joins?: 'before' | 'after';
}

/**
 * Moves a note to another lifeline of its diagram, another side, over a
 * second lifeline, or another place in time, as one step. Governed by
 * `move`. Nothing happens for a locked note, a locked lifeline to move
 * to, or a lifeline of another diagram.
 */
export const moveNote: Command<MoveNoteArgs> = (ctx, args) => {
  const note = pinnedOf(ctx.doc, args.id, 'note', ctx.kinds);
  if (!note || isLocked(ctx, args.id)) return NOTHING;
  const lifeline = args.lifeline ?? (note.node.lifeline as Id);
  if (lifeline !== note.node.lifeline) {
    const to = lifelineOf(ctx.doc, lifeline, ctx.kinds);
    if (!to || to.seq.region !== note.seq.region) return NOTHING;
    if (isLocked(ctx, lifeline)) return NOTHING;
  }
  // A second lifeline stays, unless the note moved onto it.
  let to = args.lifelineTo;
  if (to === undefined && note.node.lifelineTo !== undefined)
    to = note.node.lifelineTo === lifeline ? null : note.node.lifelineTo;
  const pins = notePins(note.seq, lifeline, to, args.side);
  if (!pins) return NOTHING;
  if (args.index !== undefined)
    pins.set.messageRange = noteRange(
      ctx.doc,
      note.seq,
      args.index,
      args.joins
    );
  const op = changeOp(note.node, pins.set, pins.unset);
  return op ? { ops: [op] } : NOTHING;
};
