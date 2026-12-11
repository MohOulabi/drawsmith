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

import { isSequenceCanvas, isSequenceRule } from '../kinds/find';
import type { Kind } from '../kinds/kind';
import { placingRegion } from '../model/region';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  MessageRange,
  Point,
} from '../model/types';
import { type Shift, shiftAt, shiftRange } from '../ops/messages';
import type { EdgeContent, Op } from '../ops/types';
import { isLocked, lookup } from './model';
import { dropOp, originOp, roomOps } from './sequence-space';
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
 *  none. `kinds`, the host's, say which regions and documents of their
 *  kinds are sequence diagrams (`isSequenceRule`). */
export function sequenceOf(
  doc: DiagramDoc,
  id: Id,
  kinds?: readonly Kind[]
): SequenceParts | undefined {
  const key = diagramKey(doc, id, kinds);
  if (key === undefined) return undefined;
  const lifelines = doc.nodes.filter(
    n => n.shape === 'lifeline' && diagramKey(doc, n.id, kinds) === key
  );
  const ids = new Set(lifelines.map(n => n.id));
  const messages = doc.edges.filter(
    e => e.variant === 'message' && ids.has(e.from) && ids.has(e.to)
  );
  return { region: key, lifelines, messages };
}

/** The sequence region round `id`, null for a whole sequence document,
 *  undefined for neither. */
function diagramKey(
  doc: DiagramDoc,
  id: Id,
  kinds: readonly Kind[] | undefined
): Id | null | undefined {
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
    return isSequenceRule(region.rule, kinds) && region.group
      ? region.group.id
      : undefined;
  return isSequenceCanvas(doc, kinds) ? null : undefined;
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
  /** The edge's other fields (label, `messageType`, `loopSide`, style).
   *  Absent `messageType`: the format's default, a synchronous call. */
  edge?: Omit<EdgeContent, 'from' | 'to' | 'variant'>;
  /** The room above messages of its diagram, by id, as `moveMessage`
   *  takes it, the new message named by its `edge.id`: so it lands at a
   *  height of its own and those after it stay where they are. Absent:
   *  it takes the next row, and those after it move down. */
  rooms?: Readonly<Record<Id, number | null>>;
}

/**
 * Adds a message between two lifelines of one sequence diagram, at a
 * place in time and with the room it is given, and selects it. A bar, a note or a fragment takes it in
 * when it lands after the range's first message and no later than its
 * last. Nothing happens unless both are lifelines of the same diagram
 * (the whole document, or one sequence region), or when either is locked
 * (`lockedBy`).
 */
export const addMessage: Command<AddMessageArgs> = (ctx, args) => {
  const { from, to } = args;
  const seq = sequenceOf(ctx.doc, from, ctx.kinds);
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
  const own = args.rooms?.[edge.id];
  if (typeof own === 'number' && Number.isFinite(own))
    edge.room = Math.round(own);
  const op: Op = { op: 'connect', from, to, edge };
  if (at !== undefined) op.at = at;
  return {
    ops: [op, ...roomOps(seq.messages, args.rooms)],
    select: [edge.id],
  };
};

/** What a message moved in time does at the edge of a fragment it lands
 *  on: `in` takes it into the fragment, `out` lets it go. */
export type FragmentEdge = 'in' | 'out';

/** Another message moved in the same step as the one `moveMessage` names,
 *  to its own place in time. */
export interface MessageTurn {
  /** The message. */
  id: Id;
  /** Its new place in time, counted as `MoveMessageArgs.index` is, among
   *  the messages as they stand once those before it have moved. */
  index: number;
}

/** Arguments of `moveMessage`. */
export interface MoveMessageArgs {
  /** The message. */
  id: Id;
  /** Its new place in time among the messages of its diagram, counted
   *  without it: 0 is first, their number less one is last. Absent: it
   *  keeps its place. */
  index?: number;
  /** Other messages of its diagram moved in the same step, each to its own
   *  place in time, in this order after it. Absent: none. */
  others?: readonly MessageTurn[];
  /** The room above messages of its diagram, by id, as the document's
   *  `room` holds it: a number sets it, null gives it back. A message not
   *  named keeps its own (see `respace`). Absent: none changes. */
  rooms?: Readonly<Record<Id, number | null>>;
  /** Fragments whose edge the message lands on, by id: `in` takes it in
   *  when the fragment ends just before it or starts just after it, `out`
   *  lets it go when it is the fragment's first or last message and the
   *  fragment holds another. Any other is left as it is. Absent: the
   *  fragments it lands in are those its place in time puts it in. */
  fragments?: Readonly<Record<Id, FragmentEdge>>;
  /** Bars, notes and fragments, by id, with the messages each runs from
   *  and to once the messages have moved: for a hand move of several
   *  messages, which says here what covered only those messages when
   *  they were taken hold of, so it goes with them however the drag
   *  went. Absent: what covers only messages moved in this step goes
   *  with them. */
  ranges?: Readonly<Record<Id, HeldRange>>;
  /** Where the sequence region round it is drawn from (the group's `x`
   *  and `y`), so what the move did not name stays where it is on the
   *  canvas. Absent, or in a whole sequence document: it stays. */
  origin?: Point;
}

/** The messages a bar, a note or a fragment runs from and to. */
export interface HeldRange {
  /** Its first message. */
  from: Id;
  /** Its last message. */
  to: Id;
  /** For a fragment, the message each of its later sections starts at, in
   *  order. Absent: its sections stay as the turns leave them. */
  sections?: readonly Id[];
}

/** The message index of edge `id` in `edges`, counted over every message
 *  of the document as the ops count them. */
function messageIndexOf(edges: readonly DiagramEdge[], id: Id): number {
  let k = 0;
  for (const e of edges) {
    if (e.id === id) return k;
    if (e.variant === 'message') k++;
  }
  return -1;
}

/** The reorder op that puts message `el` at turn `index` among the other
 *  messages of `seq` in `edges`, and `edges` after it; null when it is
 *  there already. */
function reorderMessage(
  edges: readonly DiagramEdge[],
  seq: SequenceParts,
  el: DiagramEdge,
  index: number
): { op: Op; edges: DiagramEdge[]; shift: Shift } | null {
  const order = edges.filter(
    e => e.variant === 'message' && seq.messages.some(m => m.id === e.id)
  );
  const now = order.findIndex(e => e.id === el.id);
  const others = order.filter(e => e.id !== el.id);
  const want = turn(index, others.length);
  if (now < 0 || want === now) return null;
  const rest = edges.filter(e => e.id !== el.id);
  const at = edgeSlot(rest, others, want) ?? rest.length;
  const next = [...rest];
  next.splice(at, 0, el);
  const shift: Shift = {
    t: 'move',
    i: messageIndexOf(edges, el.id),
    j: messageIndexOf(next, el.id),
  };
  return { op: { op: 'reorder', id: el.id, to: at }, edges: next, shift };
}

/** The ranges of the fragments `asked` names once the messages have
 *  moved by `shifts` and message `id` stands at `t`: taken in at an edge
 *  it lands on, or let go at one. */
function fragmentOps(
  doc: DiagramDoc,
  shifts: readonly Shift[],
  t: number,
  asked: Readonly<Record<Id, FragmentEdge>> | undefined
): Op[] {
  if (!asked) return [];
  const ops: Op[] = [];
  for (const [fid, edge] of Object.entries(asked)) {
    const f = doc.nodes.find(n => n.id === fid);
    const r = f?.messageRange;
    if (f?.shape !== 'fragment' || !r) continue;
    // Where its range and sections stand once the messages have moved.
    let [from, to] = [r.from, r.to];
    let ats = (f.branches ?? []).map(b => b.at);
    for (const sh of shifts) {
      [from, to] = shiftRange(sh, from, to);
      ats = ats.map(a => shiftAt(sh, a));
    }
    let range: MessageRange | null = null;
    if (edge === 'in') {
      if (to === t - 1) range = { from, to: t };
      else if (from === t + 1) range = { from: t, to };
    } else if (from < to) {
      if (to === t) range = { from, to: t - 1 };
      // Its first section keeps a message of its own.
      else if (from === t && ats.every(a => a > t + 1))
        range = { from: t + 1, to };
    }
    if (range)
      ops.push({ op: 'update', id: fid, set: { messageRange: range } });
  }
  return ops;
}

/** The ranges of bars, notes and fragments of `doc` that go with the
 *  messages moved, once the messages stand as in `after`, where the
 *  turns (`shifts`) leave them otherwise: each that covered two messages
 *  or more, every one of them in `moved`, runs from the first it covered
 *  to the last, with a fragment's sections starting at the messages they
 *  started at; and each named in `given` runs from and to the messages
 *  given for it. */
function heldTogether(
  doc: DiagramDoc,
  after: readonly DiagramEdge[],
  shifts: readonly Shift[],
  moved: ReadonlySet<Id>,
  given: Readonly<Record<Id, HeldRange>> | undefined
): Op[] {
  const ids = (edges: readonly DiagramEdge[]) =>
    edges.filter(e => e.variant === 'message').map(e => e.id);
  const before = ids(doc.edges);
  const now = ids(after);
  const ops: Op[] = [];
  for (const n of doc.nodes) {
    const r = n.messageRange;
    if (!r) continue;
    let held: HeldRange | undefined;
    if (given && Object.hasOwn(given, n.id)) held = given[n.id];
    else if (
      r.to > r.from &&
      r.to < before.length &&
      before.slice(r.from, r.to + 1).every(id => moved.has(id))
    )
      held = {
        from: before[r.from] as Id,
        to: before[r.to] as Id,
        sections: (n.branches ?? []).map(b => before[b.at] as Id),
      };
    if (!held) continue;
    const from = now.indexOf(held.from);
    const to = now.indexOf(held.to);
    if (from < 0 || to < from) continue;
    // Where the turns alone leave it.
    let [f, t] = [r.from, r.to];
    let ats = (n.branches ?? []).map(b => b.at);
    for (const sh of shifts) {
      [f, t] = shiftRange(sh, f, t);
      ats = ats.map(a => shiftAt(sh, a));
    }
    const set: Record<string, unknown> = {};
    if (from !== f || to !== t) set.messageRange = { from, to };
    const sections = held.sections;
    if (n.branches && sections && sections.length === n.branches.length) {
      const at = sections.map(id => now.indexOf(id));
      if (at.every(k => k > from && k <= to) && at.some((k, i) => k !== ats[i]))
        set.branches = n.branches.map((x, i) => ({ ...x, at: at[i] }));
    }
    if (Object.keys(set).length > 0) ops.push({ op: 'update', id: n.id, set });
  }
  return ops;
}

/**
 * Moves a message to another place in time within its diagram, or by the
 * room it and the messages round it are given, or both, as one step;
 * `others` move other messages of the diagram with it. Bars, notes and
 * fragments keep the messages they covered, so a message is inside a
 * range exactly when it lands after the range's first message and no
 * later than its last; one that covered only this message goes with it,
 * one that covered only messages moved in this step goes with them and
 * covers them as before (or what `ranges` says for it), and `fragments`
 * takes it into a fragment it lands at the edge of, or lets it go. Nothing happens for a locked message, or when nothing it is
 * given changes.
 */
export const moveMessage: Command<MoveMessageArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'edge' || found.el.variant !== 'message') return NOTHING;
  const seq = sequenceOf(ctx.doc, args.id, ctx.kinds);
  if (!seq || isLocked(ctx, args.id)) return NOTHING;
  if (!seq.messages.includes(found.el)) return NOTHING;
  const ops: Op[] = [];
  let edges: readonly DiagramEdge[] = ctx.doc.edges;
  const shifts: Shift[] = [];
  const turns: MessageTurn[] = [
    ...(args.index !== undefined ? [{ id: args.id, index: args.index }] : []),
    ...(args.others ?? []),
  ];
  for (const t of turns) {
    const el = seq.messages.find(m => m.id === t.id);
    if (!el || (t.id !== args.id && isLocked(ctx, t.id))) continue;
    const moved = reorderMessage(edges, seq, el, t.index);
    if (!moved) continue;
    ops.push(moved.op);
    shifts.push(moved.shift);
    edges = moved.edges;
  }
  if (shifts.length > 0 && (turns.length > 1 || args.ranges))
    ops.push(
      ...heldTogether(
        ctx.doc,
        edges,
        shifts,
        new Set(turns.map(t => t.id)),
        args.ranges
      )
    );
  ops.push(
    ...fragmentOps(
      ctx.doc,
      shifts,
      messageIndexOf(edges, args.id),
      args.fragments
    )
  );
  ops.push(...roomOps(seq.messages, args.rooms));
  const moved = originOp(ctx.doc, seq.region, args.origin);
  if (moved) ops.push(moved);
  return { ops };
};

/** Arguments of `moveLifeline`. */
export interface MoveLifelineArgs {
  /** The lifeline. */
  id: Id;
  /** Its new place among the lifelines of its diagram in `nodes` order,
   *  counted without it: left to right as drawn, or right to left for a
   *  diagram drawn `RL`. Absent: it keeps its place. */
  index?: number;
  /** The room of lifelines of its diagram, by id, as the document's
   *  `room` holds it: a number sets it, null gives it back. A lifeline
   *  not named keeps its own (see `respace`). */
  rooms?: Readonly<Record<Id, number | null>>;
  /** How far its header drops below the top row (the document's `drop`);
   *  null or 0 puts it on the row. Absent: it stays. */
  drop?: number | null;
  /** Other lifelines of its diagram moved in the same step, each to its
   *  own place and drop, in this order after it. Absent: none. */
  others?: readonly LifelineTurn[];
  /** Where the sequence region round it is drawn from (the group's `x`
   *  and `y`), so what the move did not name stays where it is on the
   *  canvas. Absent, or in a whole sequence document: it stays. */
  origin?: Point;
  /** The frame these lifelines are moved as, when they are moved as what
   *  a frame holds: the step is named for it. It changes nothing else. */
  frame?: Id;
  /** The frame the lifeline `id` is in after the move (a Mermaid `box`, a
   *  group round lifelines of its diagram): a frame's id puts it in that
   *  frame, null takes it out of the one it is in. A frame it leaves with
   *  no lifeline in it goes in the same step. Absent, or naming a group
   *  that is no frame of its diagram: it stays in the frame it is in. */
  into?: Id | null;
}

/** Whether `id` is a frame of the sequence diagram `seq`: a group not
 *  drawn by a rule of its own, held directly by the diagram's region (or
 *  by no group in a whole document). */
export function isLifelineFrame(
  doc: DiagramDoc,
  seq: SequenceParts,
  id: Id
): boolean {
  const g = doc.groups?.find(x => x.id === id);
  return !!g && !g.layout && (g.group ?? null) === seq.region;
}

/** The ops that put the lifeline `el` in the frame `into` (null: out of
 *  its frame), taking away a frame it leaves empty. */
function frameOps(
  doc: DiagramDoc,
  seq: SequenceParts,
  el: DiagramNode,
  into: Id | null
): Op[] {
  const was = el.group ?? null;
  const target = into ?? seq.region;
  if (target === was) return [];
  if (into !== null && !isLifelineFrame(doc, seq, into)) return [];
  const wasFrame = was !== null && isLifelineFrame(doc, seq, was);
  if (into === null && !wasFrame) return [];
  const ops: Op[] = [
    { op: 'update', id: el.id, set: { group: target ?? null } },
  ];
  const left =
    wasFrame &&
    !doc.nodes.some(n => n.id !== el.id && n.group === was) &&
    !doc.groups?.some(g => g.group === was);
  if (left) ops.push({ op: 'remove', id: was });
  return ops;
}

/** Another lifeline moved in the same step as the one `moveLifeline`
 *  names. */
export interface LifelineTurn {
  /** The lifeline. */
  id: Id;
  /** Its new place, counted as `MoveLifelineArgs.index` is, among the
   *  lifelines as they stand once those before it have moved. Absent: it
   *  keeps its place. */
  index?: number;
  /** How far its header drops below the top row, as
   *  `MoveLifelineArgs.drop`. Absent: it stays. */
  drop?: number | null;
}

/**
 * Moves a lifeline to another place among the lifelines of its diagram,
 * or by the room and drop it is given, or both, as one step; `others`
 * move other lifelines of the diagram with it. Their messages, bars and
 * notes go with them. Nothing happens for a locked lifeline (a locked one
 * among `others` keeps its place and drop), or when nothing it is given
 * changes.
 */
export const moveLifeline: Command<MoveLifelineArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return NOTHING;
  const seq = sequenceOf(ctx.doc, args.id, ctx.kinds);
  if (!seq || isLocked(ctx, args.id)) return NOTHING;
  const ops: Op[] = [];
  const turns: LifelineTurn[] = [
    { id: args.id, index: args.index, drop: args.drop },
    ...(args.others ?? []).filter(
      t => t.id !== args.id && !isLocked(ctx, t.id)
    ),
  ];
  let nodes = ctx.doc.nodes;
  for (const t of turns) {
    const el = seq.lifelines.find(n => n.id === t.id);
    if (!el) continue;
    if (t.index !== undefined) {
      const order = nodes.filter(n => seq.lifelines.includes(n));
      const others = order.filter(n => n !== el);
      const want = turn(t.index, others.length);
      if (want !== order.indexOf(el)) {
        const rest = nodes.filter(n => n !== el);
        const next = others[want];
        const last = others.at(-1);
        const at = next
          ? rest.indexOf(next)
          : last
            ? rest.indexOf(last) + 1
            : rest.length;
        ops.push({ op: 'reorder', id: t.id, to: at });
        nodes = [...rest];
        nodes.splice(at, 0, el);
      }
    }
  }
  ops.push(...roomOps(seq.lifelines, args.rooms));
  const self = seq.lifelines.find(n => n.id === args.id);
  if (self && args.into !== undefined)
    ops.push(...frameOps(ctx.doc, seq, self, args.into));
  for (const t of turns) {
    const el = seq.lifelines.find(n => n.id === t.id);
    const dropped = el && dropOp(el, t.drop);
    if (dropped) ops.push(dropped);
  }
  const moved = originOp(ctx.doc, seq.region, args.origin);
  if (moved) ops.push(moved);
  return { ops };
};

/**
 * The selection grown by what follows the messages in it, in time: in
 * each sequence diagram where it holds a message, every message from the
 * first selected one on, and every fragment, bar and note whose range
 * starts there or later. Hidden elements are passed over. The selection
 * comes first, in its order, then what was added, in document order.
 * Null when it holds no message or nothing would be added. `kinds` are
 * the host's, as `sequenceOf` takes them.
 */
export function followingSelection(
  doc: DiagramDoc,
  selection: readonly Id[],
  kinds?: readonly Kind[]
): Id[] | null {
  /** The first selected message's index, and its diagram, by diagram. */
  const from = new Map<Id | null, { k: number; seq: SequenceParts }>();
  for (const id of selection) {
    const found = lookup(doc, id);
    if (found?.kind !== 'edge' || found.el.variant !== 'message') continue;
    const seq = sequenceOf(doc, id, kinds);
    if (!seq?.messages.includes(found.el)) continue;
    const k = messageIndexOf(doc.edges, id);
    const was = from.get(seq.region);
    if (was === undefined || k < was.k) from.set(seq.region, { k, seq });
  }
  if (from.size === 0) return null;
  const chosen = new Set(selection);
  const out = [...selection];
  const add = (id: Id) => {
    if (chosen.has(id)) return;
    chosen.add(id);
    out.push(id);
  };
  for (const [region, { k, seq }] of from) {
    for (const n of doc.nodes) {
      if (n.hidden || !n.messageRange || n.messageRange.from < k) continue;
      if (diagramKey(doc, n.id, kinds) === region) add(n.id);
    }
    for (const m of seq.messages)
      if (!m.hidden && messageIndexOf(doc.edges, m.id) >= k) add(m.id);
  }
  // Nodes before edges, each in document order, after the selection.
  const added = out.slice(selection.length);
  const rank = new Map<Id, number>();
  for (const [i, n] of doc.nodes.entries()) rank.set(n.id, i);
  for (const [i, e] of doc.edges.entries())
    rank.set(e.id, doc.nodes.length + i);
  added.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
  return added.length > 0 ? [...selection, ...added] : null;
}
