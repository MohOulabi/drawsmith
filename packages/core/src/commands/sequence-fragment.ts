/* A fragment of a sequence diagram (`loop`, `alt`, `opt` and the rest)
   edited by the messages it holds: added round messages, its first or
   last message moved so it takes messages in or lets them go, slid over
   other messages, and its sections (`else`, `and`) added, moved and
   removed. Its box is the layout's, fitted round what it holds; a command
   writes only `messageRange` and `branches`, counted as the document
   counts messages. A section always starts after the fragment's first
   message, and only the last may be empty. */

import type { Kind } from '../kinds/kind';
import type {
  DiagramDoc,
  DiagramNode,
  FragmentBranch,
  Id,
  MessageRange,
} from '../model/types';
import type { NodeContent } from '../ops/types';
import { isLocked, lookup, targets } from './model';
import { type SequenceParts, sequenceOf } from './sequence';
import { ends } from './sequence-parts';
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

/** A fragment, with its diagram (read from its first message) and the
 *  document index of each message of that diagram. */
function fragmentOf(
  doc: DiagramDoc,
  id: Id,
  kinds: readonly Kind[] | undefined
):
  | {
      node: DiagramNode;
      range: MessageRange;
      seq: SequenceParts;
      turns: number[];
    }
  | undefined {
  const found = lookup(doc, id);
  if (found?.kind !== 'node' || found.el.shape !== 'fragment') return;
  const range = found.el.messageRange;
  if (!range) return;
  const first = doc.edges.filter(e => e.variant === 'message')[range.from];
  const seq = first && sequenceOf(doc, first.id, kinds);
  if (!seq) return;
  return { node: found.el, range, seq, turns: turnsOf(doc, seq) };
}

/** The sections of a fragment from `from` to `to` (turns): each starts
 *  after the one before, the first after `from`, and none after one past
 *  `to`. */
function keptSections(
  branches: readonly FragmentBranch[] | undefined,
  turns: readonly number[],
  from: number,
  to: number
): FragmentBranch[] | undefined {
  if (!branches || branches.length === 0) return branches?.slice();
  let low = from + 1;
  return branches.map(b => {
    const t = clampTurn(turnAt(turns, b.at), low, to + 1);
    low = Math.min(t + 1, to + 1);
    return { ...b, at: indexAt(turns, t) };
  });
}

/** Arguments of `addFragment`. */
export interface AddFragmentArgs {
  /** The messages it is drawn round: from the first of them to the last,
   *  those between included. Absent: the selection. Messages of one
   *  diagram only, that of the first message named. */
  ids?: readonly Id[];
  /** Its kind, as its tab shows it: `loop`, `alt`, `opt`, `par`,
   *  `critical`, `break`, or other words. Empty: a highlighted band with
   *  no tab. Absent: `loop`. */
  label?: string;
  /** The condition of its first section. Absent: none. */
  guard?: string;
  /** Its id. Absent: a new one. */
  id?: Id;
}

/**
 * Adds a fragment round messages of one sequence diagram, from the first
 * named to the last, and selects it. Of two fragments round the same
 * messages, the new one is drawn inside. Nothing happens when no message
 * of a sequence diagram is named.
 */
export const addFragment: Command<AddFragmentArgs> = (ctx, args) => {
  let seq: SequenceParts | undefined;
  const picked: number[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'edge' || found.el.variant !== 'message') continue;
    const of = sequenceOf(ctx.doc, id, ctx.kinds);
    if (!of?.messages.includes(found.el)) continue;
    seq ??= of;
    if (of.region !== seq.region) continue;
    picked.push(indexOfMessage(ctx.doc, id));
  }
  if (!seq || picked.length === 0) return NOTHING;
  const id = args.id ?? ctx.newId('node');
  const node: NodeContent = {
    id,
    label: args.label ?? 'loop',
    shape: 'fragment',
    messageRange: { from: Math.min(...picked), to: Math.max(...picked) },
    ...(args.guard ? { guard: args.guard } : {}),
    ...(seq.region === null ? {} : { group: seq.region }),
  };
  return { ops: [{ op: 'add', node }], select: [id] };
};

/** Arguments of `setFragmentRange`. */
export interface SetFragmentRangeArgs {
  /** The fragment. */
  id: Id;
  /** The message it now starts at. Absent: it stays. */
  from?: Id;
  /** The message it now ends at. Absent: it stays. */
  to?: Id;
}

/**
 * Takes messages into a fragment or lets them go by moving its first or
 * last message, or both, to other messages of its diagram. An end taken
 * past the other stops at it. A section the move would leave starting
 * outside the fragment starts at its edge instead: the first after its
 * first message, the last empty after its last. Governed by `resize`.
 * Nothing happens for a locked fragment or a message of another diagram.
 */
export const setFragmentRange: Command<SetFragmentRangeArgs> = (ctx, args) => {
  const f = fragmentOf(ctx.doc, args.id, ctx.kinds);
  if (!f || isLocked(ctx, args.id)) return NOTHING;
  const range = ends(ctx.doc, f.seq, f.range, args.from, args.to);
  if (!range) return NOTHING;
  return rangeResult(f.node, f.turns, range, f.node.branches);
};

/** The change that gives fragment `node` `range` and its sections kept
 *  inside it. */
function rangeResult(
  node: DiagramNode,
  turns: readonly number[],
  range: MessageRange,
  branches: readonly FragmentBranch[] | undefined
): CommandResult {
  const set: Record<string, unknown> = { messageRange: range };
  const kept = keptSections(
    branches,
    turns,
    turnAt(turns, range.from),
    turnAt(turns, range.to)
  );
  if (kept && kept.length > 0) set.branches = kept;
  const op = changeOp(node, set);
  return op ? { ops: [op] } : NOTHING;
}

/** Arguments of `moveFragment`. */
export interface MoveFragmentArgs {
  /** The fragment. */
  id: Id;
  /** The message it now starts at. It holds as many messages as before,
   *  or as many as there are after that one, and its sections move with
   *  it. */
  from: Id;
}

/**
 * Slides a fragment over the messages of its diagram so it starts at
 * another message, holding as many as it held; the messages do not move.
 * Its sections keep their places within it, and a note pinned to a
 * lifeline whose row lies inside it goes with it (a locked note stays). Governed by `move`. Nothing
 * happens for a locked fragment or a message of another diagram.
 */
export const moveFragment: Command<MoveFragmentArgs> = (ctx, args) => {
  const f = fragmentOf(ctx.doc, args.id, ctx.kinds);
  if (!f || isLocked(ctx, args.id)) return NOTHING;
  if (!f.seq.messages.some(m => m.id === args.from)) return NOTHING;
  const start = turnAt(f.turns, indexOfMessage(ctx.doc, args.from));
  const was = turnAt(f.turns, f.range.from);
  const span = turnAt(f.turns, f.range.to) - was;
  const end = Math.min(f.turns.length - 1, start + span);
  const by = start - was;
  const branches = f.node.branches?.map(b => ({
    ...b,
    at: indexAt(f.turns, turnAt(f.turns, b.at) + by),
  }));
  const ops = [
    ...rangeResult(
      f.node,
      f.turns,
      { from: indexAt(f.turns, start), to: indexAt(f.turns, end) },
      branches
    ).ops,
  ];
  // The notes whose row lies inside it go with it, kept within it.
  for (const n of ops.length > 0 ? ctx.doc.nodes : []) {
    const r = n.messageRange;
    const at = r ? turnAt(f.turns, r.from) - was : -1;
    if (n.shape !== 'note' || !r || at < 0 || at > span) continue;
    if (isLocked(ctx, n.id) || !f.seq.lifelines.some(l => l.id === n.lifeline))
      continue;
    const op = changeOp(n, {
      messageRange: {
        from: indexAt(f.turns, Math.min(start + at, end)),
        to: indexAt(f.turns, Math.min(turnAt(f.turns, r.to) + by, end + 1)),
      },
    });
    if (op) ops.push(op);
  }
  return { ops };
};

/** Arguments of `addSection`. */
export interface AddSectionArgs {
  /** The fragment. */
  id: Id;
  /** The message the section starts at: one the fragment holds, after its
   *  first. */
  at: Id;
  /** Its words with their keyword, such as `else no MFA`. Absent:
   *  `else`. */
  label?: string;
}

/**
 * Adds a section to a fragment, starting at one of its messages after the
 * first. Nothing happens for a locked fragment, a message it does not
 * hold or its first, or where a section starts already.
 */
export const addSection: Command<AddSectionArgs> = (ctx, args) => {
  const f = fragmentOf(ctx.doc, args.id, ctx.kinds);
  if (!f || isLocked(ctx, args.id)) return NOTHING;
  if (!f.seq.messages.some(m => m.id === args.at)) return NOTHING;
  const at = indexOfMessage(ctx.doc, args.at);
  if (at <= f.range.from || at > f.range.to) return NOTHING;
  const branches = [...(f.node.branches ?? [])];
  if (branches.some(b => b.at === at)) return NOTHING;
  let k = 0;
  while (k < branches.length && (branches[k] as FragmentBranch).at < at) k++;
  branches.splice(k, 0, { at, label: args.label ?? 'else' });
  const op = changeOp(f.node, { branches });
  return op ? { ops: [op] } : NOTHING;
};

/** Arguments of `moveSection`. */
export interface MoveSectionArgs {
  /** The fragment. */
  id: Id;
  /** Which section, as its place in `branches`. */
  index: number;
  /** The message it now starts at, or null for an empty last section
   *  after the fragment's last message. It stops short of the sections
   *  before and after it: each keeps a message, the last may be empty. */
  at: Id | null;
}

/**
 * Moves where a section of a fragment starts to another of its messages.
 * It stops after the section before it (or the fragment's first message)
 * and before the section after it (or one past the fragment's last
 * message). Governed by `move`. Nothing happens for a locked fragment or
 * a message of another diagram.
 */
export const moveSection: Command<MoveSectionArgs> = (ctx, args) => {
  const f = fragmentOf(ctx.doc, args.id, ctx.kinds);
  const list = f?.node.branches;
  const b = list?.[args.index];
  if (!f || !list || !b || isLocked(ctx, args.id)) return NOTHING;
  const turn = sectionTurn(ctx.doc, f.seq, f.turns, f.range, args.at);
  if (turn === null) return NOTHING;
  const before = list[args.index - 1];
  const after = list[args.index + 1];
  const low =
    (before ? turnAt(f.turns, before.at) : turnAt(f.turns, f.range.from)) + 1;
  const high = after
    ? turnAt(f.turns, after.at) - 1
    : turnAt(f.turns, f.range.to) + 1;
  if (low > high) return NOTHING;
  const at = indexAt(f.turns, clampTurn(turn, low, high));
  const branches = list.map((x, k) => (k === args.index ? { ...x, at } : x));
  const op = changeOp(f.node, { branches });
  return op ? { ops: [op] } : NOTHING;
};

/** The turn of message `at` of `seq`, or one past the fragment's last for
 *  null; null when it names a message of no diagram of `seq`. */
function sectionTurn(
  doc: DiagramDoc,
  seq: SequenceParts,
  turns: readonly number[],
  range: MessageRange,
  at: Id | null
): number | null {
  if (at === null) return turnAt(turns, range.to) + 1;
  if (!seq.messages.some(m => m.id === at)) return null;
  return turnAt(turns, indexOfMessage(doc, at));
}

/** Arguments of `removeSection` and of what names one section. */
export interface SectionArgs {
  /** The fragment. */
  id: Id;
  /** Which section, as its place in `branches`. */
  index: number;
}

/**
 * Removes a section of a fragment: its messages join the section before
 * it. Governed by `delete`. Nothing happens for a locked fragment.
 */
export const removeSection: Command<SectionArgs> = (ctx, args) => {
  const f = fragmentOf(ctx.doc, args.id, ctx.kinds);
  const list = f?.node.branches;
  if (!f || !list?.[args.index] || isLocked(ctx, args.id)) return NOTHING;
  const rest = list.filter((_, k) => k !== args.index);
  const op = changeOp(
    f.node,
    rest.length > 0 ? { branches: rest } : {},
    rest.length > 0 ? [] : ['branches']
  );
  return op ? { ops: [op] } : NOTHING;
};

/** Arguments of `relabelSection`. */
export interface RelabelSectionArgs extends SectionArgs {
  /** Its words with their keyword, such as `else no MFA`. */
  label: string;
}

/**
 * Changes the words of a section of a fragment. The first section's
 * condition is the fragment's `guard`, set as any field is. Governed by
 * `editText`. Nothing happens for a locked fragment.
 */
export const relabelSection: Command<RelabelSectionArgs> = (ctx, args) => {
  const f = fragmentOf(ctx.doc, args.id, ctx.kinds);
  const list = f?.node.branches;
  if (!f || !list?.[args.index] || isLocked(ctx, args.id)) return NOTHING;
  if (typeof args.label !== 'string') return NOTHING;
  const branches = list.map((x, k) =>
    k === args.index ? { ...x, label: args.label } : x
  );
  const op = changeOp(f.node, { branches });
  return op ? { ops: [op] } : NOTHING;
};

/**
 * The messages of the sequence diagram round `id` whose lines lie from
 * `top` to `bottom`, given each message's drawn line by id: the first and
 * the last of them, as a fragment's edges dragged there would hold. Null
 * when no line lies there.
 */
export function messagesWithin(
  doc: DiagramDoc,
  id: Id,
  lines: Readonly<Record<Id, number>>,
  top: number,
  bottom: number,
  kinds?: readonly Kind[]
): { from: Id; to: Id } | null {
  const f = fragmentOf(doc, id, kinds);
  const seq = f?.seq ?? sequenceOf(doc, id, kinds);
  if (!seq) return null;
  const inside = seq.messages.filter(m => {
    const y = lines[m.id];
    return y !== undefined && y >= top && y <= bottom;
  });
  const first = inside[0];
  const last = inside.at(-1);
  return first && last ? { from: first.id, to: last.id } : null;
}
