/* A sequence document read into its parts: lifelines in the order they are
   drawn, messages in time order, and the activation bars, fragments and
   notes with the messages they span. Nothing here has a position yet. */

import type { NodeSize, Size, Sizes } from '../../geometry/types';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
} from '../../model/types';
import type { Prepared } from '../graph';
import { BAR_NEST, BAR_W } from './metrics';

/**
 * An inclusive range of message indices, read from a `messageRange`. A range
 * that starts at or after the last message is `{ from: count, to: count }`:
 * it sits after every message. A range that runs past the last message is
 * cut at the last one.
 */
export interface Span {
  from: number;
  to: number;
}

/** One message edge, at its place in time. */
export interface Message {
  edge: DiagramEdge;
  /** Its index among the message edges. */
  index: number;
  /** Drawn as a message: visible, between two visible lifelines. */
  drawn: boolean;
  /** From a lifeline to itself. */
  self: boolean;
  /** The size of its middle label, when it has one. */
  label?: Size;
}

/** An activation bar on a lifeline. */
export interface Bar {
  node: DiagramNode;
  lifeline: Id;
  span: Span;
  w: number;
  /** How many bars on the same lifeline it is nested in. */
  depth: number;
  /** Its left edge, from the lifeline's stem. */
  dx: number;
}

/** A combined fragment. */
export interface Fragment {
  node: DiagramNode;
  span: Span;
  /** The fragment it is nested in, as an index into `fragments`. */
  parent?: number;
}

/**
 * A note. It has a row of its own, before message `slot` (`slot` equal to
 * the number of messages is after the last one), and belongs to the
 * fragments and sections that message `anchor` is in.
 *
 * A note that names its lifeline sits before message `to` of its range and
 * belongs where message `from` is: so a note written as the last thing
 * inside a fragment has its row before the next message, outside, but is
 * drawn inside. A note that names no lifeline sits before message `from`
 * and belongs where that message is.
 */
export interface Note {
  node: DiagramNode;
  span: Span;
  slot: number;
  anchor: number;
}

/** A sequence document's parts. Fragments are sorted outer first. */
export interface SequenceModel {
  doc: DiagramDoc;
  p: Prepared;
  /** Visible lifelines, left to right as drawn. */
  lifelines: DiagramNode[];
  /** Each lifeline's place in `lifelines`. */
  column: Map<Id, number>;
  /** Every message edge, hidden or not, in time order. */
  messages: Message[];
  bars: Bar[];
  fragments: Fragment[];
  notes: Note[];
  /** Nodes pinned to a lifeline without a range (destroy marks). */
  marks: DiagramNode[];
  /** Everything else that is visible: drawn below the sequence. */
  others: DiagramNode[];
  /** Fragments whose ranges overlap without one holding the other. */
  crossing: Id[];
  /** Each visible node's measured size, with a fragment's guard and
   *  section label sizes when sizing gave them. */
  measured: Map<Id, NodeSize>;
  /** Laid out afresh: the room and drops a person gave are not read. */
  fresh: boolean;
}

/** The span of a `messageRange` among `count` messages. */
export function spanOf(
  range: { from: number; to: number },
  count: number
): Span {
  const a = Math.max(0, Math.floor(Math.min(range.from, range.to)));
  const b = Math.floor(Math.max(range.from, range.to));
  if (!(a < count)) return { from: count, to: count };
  return { from: a, to: Math.min(b, count - 1) };
}

function overlap(a: Span, b: Span): boolean {
  return a.from <= b.to && b.from <= a.to;
}

function holds(outer: Span, inner: Span): boolean {
  return outer.from <= inner.from && inner.to <= outer.to;
}

/** Reads a sequence document. `p` gives the visible nodes and their sizes.
 *  `drawn`, the ids drawn on screen, for a diagram that grows from that
 *  drawing as text arrives: a fragment with no range yet is one just
 *  opened, read as empty after the last message, where its first message
 *  will go (without `drawn` it is drawn below with the other nodes); and a
 *  note new since, after the last message, was written inside it.
 *  `fresh` leaves out the room and drops a person gave. */
export function readSequence(
  doc: DiagramDoc,
  p: Prepared,
  sizes?: Sizes,
  drawn?: Set<Id>,
  fresh = false
): SequenceModel {
  const isLifeline = (n: DiagramNode) => n.shape === 'lifeline';
  const lifelines = p.nodes.filter(isLifeline);
  if (doc.direction === 'RL') lifelines.reverse();
  const column = new Map(lifelines.map((n, i) => [n.id, i]));

  const all = doc.edges.filter(e => e.variant === 'message');
  const count = all.length;
  const messages: Message[] = all.map((edge, index) => {
    const drawn = !edge.hidden && column.has(edge.from) && column.has(edge.to);
    const label = p.labels.get(edge.id)?.label;
    return {
      edge,
      index,
      drawn,
      self: edge.from === edge.to,
      ...(label && drawn ? { label } : {}),
    };
  });

  const bars: Bar[] = [];
  const fragments: Fragment[] = [];
  const notes: Note[] = [];
  const marks: DiagramNode[] = [];
  const others: DiagramNode[] = [];
  /* Whether a fragment with no range yet was drawn before: one opened
     while text arrives, still waiting for its first message. */
  const opened = p.nodes.some(
    n => n.shape === 'fragment' && !n.messageRange && drawn?.has(n.id)
  );
  for (const n of p.nodes) {
    if (isLifeline(n)) continue;
    const range = n.messageRange;
    if (n.shape === 'fragment' && (range || drawn))
      fragments.push({
        node: n,
        span: range ? spanOf(range, count) : { from: count, to: count },
      });
    else if (n.shape === 'note' && range) {
      const span = spanOf(range, count);
      if (n.lifeline === undefined)
        notes.push({ node: n, span, slot: span.from, anchor: span.from });
      else {
        const at = (v: number) => Math.min(count, Math.max(0, Math.floor(v)));
        const slot = at(Math.max(range.from, range.to));
        /* A note new after the last message, while a fragment opened
           before it waits for its first message, was written inside that
           fragment and belongs there. */
        const anchor =
          opened && slot === count && !drawn?.has(n.id)
            ? count
            : Math.min(slot, at(Math.min(range.from, range.to)));
        notes.push({ node: n, span, slot, anchor });
      }
    } else if (n.lifeline !== undefined && column.has(n.lifeline)) {
      if (!range) marks.push(n);
      else {
        /* A bar with no message to span sits on the last one; with no
           messages at all it has nowhere to be and is drawn below. */
        if (count === 0) {
          others.push(n);
          continue;
        }
        const s = spanOf(range, count);
        const span = s.from < count ? s : { from: count - 1, to: count - 1 };
        bars.push({
          node: n,
          lifeline: n.lifeline,
          span,
          w: n.w ?? BAR_W,
          depth: 0,
          dx: 0,
        });
      }
    } else others.push(n);
  }

  /* A bar is nested one deeper than the deepest bar before it in `nodes`,
     on the same lifeline, that it overlaps. */
  bars.forEach((b, i) => {
    for (let j = 0; j < i; j++) {
      const o = bars[j] as Bar;
      if (o.lifeline === b.lifeline && overlap(o.span, b.span))
        b.depth = Math.max(b.depth, o.depth + 1);
    }
    b.dx = -b.w / 2 + b.depth * BAR_NEST;
  });

  /* Of two fragments with the same range, the one earlier in `nodes`
     encloses the other; otherwise the one starting sooner, or longer. */
  const order = (a: { span: Span }, b: { span: Span }) =>
    a.span.from - b.span.from || b.span.to - a.span.to;

  /* Fragments outer first; each is nested in the nearest earlier one that
     holds its range. Two fragments whose ranges overlap without one holding
     the other cannot both be drawn properly; both are drawn as they are. */
  const sortedFragments = fragments
    .map((f, i) => ({ f, i }))
    .sort((x, y) => order(x.f, y.f) || x.i - y.i)
    .map(x => x.f);
  const crossing: Id[] = [];
  const stack: number[] = [];
  sortedFragments.forEach((f, i) => {
    while (stack.length > 0) {
      const top = sortedFragments[stack[stack.length - 1] as number];
      if (top && holds(top.span, f.span)) break;
      if (top && overlap(top.span, f.span)) crossing.push(f.node.id);
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    if (parent !== undefined) f.parent = parent;
    stack.push(i);
  });

  return {
    doc,
    p,
    lifelines,
    column,
    messages,
    bars,
    fragments: sortedFragments,
    notes,
    marks,
    others,
    crossing,
    measured: new Map((sizes?.nodes ?? []).map(s => [s.id, s])),
    fresh,
  };
}

/**
 * The room a person gave one thing of a row of things (`room` on a
 * message, or on a lifeline), as layout reads it: none when it is absent
 * or `fresh` is set, and less than none only when the thing before also
 * holds `room` (`before`, absent for the first), so a thing added between
 * two that were pulled close is given its full space and lands on
 * neither.
 */
export function roomOf(
  room: number | undefined,
  before: number | undefined,
  fresh: boolean
): number {
  if (fresh || room === undefined || !Number.isFinite(room)) return 0;
  return room >= 0 || before !== undefined ? room : 0;
}

/** The room of message `i` that counts (`roomOf`): a message not drawn
 *  has none, and the message before it decides whether less than none
 *  counts. */
export function messageRoom(m: SequenceModel, i: number): number {
  const msg = m.messages[i];
  if (!msg?.drawn) return 0;
  return roomOf(msg.edge.room, m.messages[i - 1]?.edge.room, m.fresh);
}

/** The room of the lifeline at drawing place `i` that counts (`roomOf`):
 *  the space before it in the document's order, which in a diagram read
 *  right to left is the gap after it as drawn. The first lifeline has
 *  nothing before it and none. */
export function lifelineRoom(m: SequenceModel, i: number): number {
  const rtl = m.doc.direction === 'RL';
  const before = m.lifelines[rtl ? i + 1 : i - 1];
  if (!before) return 0;
  return roomOf(m.lifelines[i]?.room, before.room, m.fresh);
}

/** The bars on `lifeline` that are active at message `row`. */
export function barsAt(m: SequenceModel, lifeline: Id, row: number): Bar[] {
  return m.bars.filter(
    b => b.lifeline === lifeline && b.span.from <= row && row <= b.span.to
  );
}

/**
 * Where a message line meets a lifeline at message `row`, from its stem:
 * on the edge of the outermost active bar on the side the line goes
 * (`toward` is 1 for right, -1 for left), on the side of the header box
 * when the lifeline is created by this message, or on the stem.
 * `leaving` leaves out bars that start at this row, for the start of a
 * self-message, which leaves the bar it was sent from and comes back to
 * the one it opens.
 */
export function endOffset(
  m: SequenceModel,
  lifeline: Id,
  row: number,
  toward: 1 | -1,
  leaving = false
): number {
  const node = m.lifelines[m.column.get(lifeline) ?? -1];
  if (node && node.createAt === row) {
    const w = m.p.nodeSize.get(lifeline)?.w ?? 0;
    return (toward * w) / 2;
  }
  let at = 0;
  for (const b of barsAt(m, lifeline, row)) {
    if (leaving && b.span.from === row) continue;
    at = toward > 0 ? Math.max(at, b.dx + b.w) : Math.min(at, b.dx);
  }
  return at;
}
