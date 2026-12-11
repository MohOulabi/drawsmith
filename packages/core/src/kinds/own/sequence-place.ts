/* Where a part of a sequence diagram goes when a person puts it
   somewhere, worked out as the arguments of one command: for a lifeline,
   the turn among the lifelines its tail lands at, the room that puts it
   there and keeps every other tail where it is drawn, its header's drop,
   and the corner the diagram is drawn from, moved by as much as the
   layout moved the first lifeline that stays, so nothing else moves on
   the canvas; for messages, their turns in time, their room and the
   fragments one joins or leaves. Each answer tries its command on the
   unit (`ctx.after`) and lays the result out at once (`ctx.layout`), and
   writes nothing. */

import type { Geometry } from '../../geometry/types';
import { rowRooms } from '../../model/sequence-rooms';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Point,
} from '../../model/types';
import type { KindContext, KindStart, LandingRun } from '../moves';

/** What the placing reads of a move's context. */
export type PlaceContext = Pick<
  KindContext,
  'doc' | 'origin' | 'layout' | 'after'
>;

/** How near another lifeline's tail one may come, in canvas units, before
 *  it passes it. */
const LEAST_TAIL_GAP = 24;

/** The lifelines of a sequence diagram's own document, in `nodes` order. */
export function lifelinesOf(doc: DiagramDoc): DiagramNode[] {
  return doc.nodes.filter(n => n.shape === 'lifeline');
}

/** The messages between two lifelines of a sequence diagram's own
 *  document, in time order. */
export function messagesOf(doc: DiagramDoc): DiagramEdge[] {
  const ids = new Set(lifelinesOf(doc).map(n => n.id));
  return doc.edges.filter(
    e => e.variant === 'message' && ids.has(e.from) && ids.has(e.to)
  );
}

function run(command: string, args: unknown): LandingRun {
  return { command, args };
}

/** `doc` as the layout draws it with no room and no drop a person gave. */
function unspaced(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      if (n.room === undefined && n.drop === undefined) return n;
      const { room: _r, drop: _d, ...rest } = n;
      return rest;
    }),
    edges: doc.edges.map(e => {
      if (e.room === undefined) return e;
      const { room: _r, ...rest } = e;
      return rest;
    }),
  };
}

/** A sequence diagram as it was drawn when a person took hold of a part of
 *  it: where each lifeline's tail and header top were. */
export interface SpacedStart {
  /** Drawn right to left. */
  rtl: boolean;
  /** Each lifeline's tail across, by id. */
  stems: ReadonlyMap<Id, number>;
  /** Each lifeline's header top, by id. */
  tops: ReadonlyMap<Id, number>;
  /** The top row's height: where a header with no drop stands. */
  row: number;
}

/** Where the lifelines of a diagram were drawn at `start`. Null when one
 *  of them is not drawn. */
export function spacedStart(
  start: KindStart,
  rtl: boolean
): SpacedStart | null {
  const stems = new Map<Id, number>();
  const tops = new Map<Id, number>();
  let row = Number.POSITIVE_INFINITY;
  const lifelines = lifelinesOf(start.doc);
  if (lifelines.length === 0) return null;
  for (const l of lifelines) {
    const b = start.boxes.get(l.id);
    if (!b) return null;
    stems.set(l.id, b.x + b.w / 2);
    tops.set(l.id, b.y);
    if (l.createAt === undefined) row = Math.min(row, b.y - (l.drop ?? 0));
  }
  return { rtl, stems, tops, row: Number.isFinite(row) ? row : 0 };
}

/** What a person asks of a lifeline: its tail across at `x`, and its
 *  header dropped `drop` below the top row (null: on the row; absent: as
 *  it is). `others` are lifelines taken with it, each across by as much
 *  as it goes, with a drop of its own, and `block` keeps them side by
 *  side. */
export interface LifelineAsk {
  id: Id;
  x: number;
  drop?: number | null;
  others?: readonly { id: Id; drop?: number | null }[];
  /** Whether they go as one block: no lifeline that stays comes to stand
   *  between them, the block passes a lifeline once its tail nearest it
   *  has passed that lifeline's tail, and its headers are never left over
   *  the header of a lifeline beside it, the lifelines after it moving
   *  along. Absent: each takes the turn its own tail lands at. */
  block?: boolean;
}

/** Given where a tail is asked to stand and its automatic place (null for
 *  the first lifeline, which has none), where it stands, and whether it
 *  took its automatic place, so it gives its room back. */
export type SeatPick = (
  x: number,
  seat: number | null
) => { x: number; automatic: boolean };

/** The arguments of `moveLifeline` the placing gives. */
export interface LifelineArgs {
  id: Id;
  index: number;
  rooms?: Record<Id, number | null>;
  drop?: number | null;
  others?: { id: Id; index: number; drop?: number | null }[];
  origin?: Point;
}

/** What `placeLifeline` gives: the move's arguments, where the lifeline's
 *  tail stands, and where it would stand with no room of its own (its
 *  automatic place). */
export interface LifelinePlace {
  args: LifelineArgs;
  x: number;
  seat: number | null;
}

/** The turn among the other lifelines a tail at `x` takes, by where they
 *  were drawn, and `x` kept clear of the tails beside it. */
function turnAt(
  start: SpacedStart,
  id: Id,
  x: number
): { index: number; x: number } {
  const others = [...start.stems].filter(([k]) => k !== id);
  const before = (v: number) => (start.rtl ? v > x : v < x);
  let index = 0;
  while (index < others.length && before((others[index] as [Id, number])[1]))
    index++;
  const sign = start.rtl ? -1 : 1;
  const prev = others[index - 1]?.[1];
  const next = others[index]?.[1];
  let at = x;
  if (prev !== undefined)
    at = sign * Math.max(sign * at, sign * prev + LEAST_TAIL_GAP);
  if (next !== undefined)
    at = sign * Math.min(sign * at, sign * next - LEAST_TAIL_GAP);
  return { index, x: at };
}

/**
 * The turns that take the things of `now` to `order`, one for each thing
 * in `moved`, `lead` first and then the rest as `order` has them: each
 * put just after the last thing that comes before it in `order` and
 * either stays or has had its turn already. An index is counted without
 * the thing itself, among the things as they stand once the turns before
 * it are taken, as `moveLifeline` and `moveMessage` count one.
 */
export function turnsFor(
  now: readonly Id[],
  order: readonly Id[],
  moved: ReadonlySet<Id>,
  lead: Id
): { id: Id; index: number }[] {
  const rank = new Map(order.map((id, k) => [id, k]));
  const list = [...now];
  const settled = new Set(now.filter(id => !moved.has(id)));
  const out: { id: Id; index: number }[] = [];
  const turns = [lead, ...order.filter(id => moved.has(id) && id !== lead)];
  for (const id of turns) {
    const from = list.indexOf(id);
    const r = rank.get(id);
    if (from < 0 || r === undefined) continue;
    list.splice(from, 1);
    let at = 0;
    list.forEach((x, k) => {
      const before = rank.get(x);
      if (settled.has(x) && before !== undefined && before < r) at = k + 1;
    });
    list.splice(at, 0, id);
    settled.add(id);
    out.push({ id, index: at });
  }
  return out;
}

/** How far across the lifelines `moved` go together when the one that
 *  leads is asked to go `dx`: as far, but each kept clear of every tail
 *  that stays, on the side of it it is asked to. */
function togetherBy(
  start: SpacedStart,
  moved: ReadonlySet<Id>,
  dx: number
): number {
  const mine = [...start.stems].filter(([k]) => moved.has(k)).map(([, v]) => v);
  let least = Number.NEGATIVE_INFINITY;
  let most = Number.POSITIVE_INFINITY;
  for (const from of mine)
    for (const [k, stays] of start.stems) {
      if (moved.has(k)) continue;
      if (from + dx >= stays)
        least = Math.max(least, stays + LEAST_TAIL_GAP - from);
      else most = Math.min(most, stays - LEAST_TAIL_GAP - from);
    }
  return Math.min(Math.max(dx, least), most);
}

/**
 * The order the lifelines of `start` stand in once `moved`, one block, has
 * gone `dx` across: the block whole, past each lifeline that stays once its
 * tail nearest that lifeline has passed that lifeline's tail, and every
 * other lifeline in the order it stood. A lifeline that stays and stood
 * between them, as a locked one of a frame, stays on the side of the
 * block's middle it is on.
 */
function blockOrder(
  start: SpacedStart,
  moved: ReadonlySet<Id>,
  dx: number
): Id[] {
  const sign = start.rtl ? -1 : 1;
  const at = (k: Id) => sign * (start.stems.get(k) as number);
  const mine = [...start.stems.keys()].filter(k => moved.has(k));
  const xs = mine.map(at);
  const low = Math.min(...xs);
  const high = Math.max(...xs);
  const by = sign * dx;
  const stay = [...start.stems.keys()].filter(k => !moved.has(k));
  const before = (k: Id) => {
    const x = at(k);
    if (x < low) return x <= low + by;
    if (x > high) return x < high + by;
    return x < (low + high) / 2 + by;
  };
  const ahead = stay.filter(before);
  return [...ahead, ...mine, ...stay.filter(k => !ahead.includes(k))];
}

/** How far apart the headers of two neighbours stand at least once a
 *  person puts a lifeline between them, in canvas units, where the
 *  layout's own spacing would put them closer still. */
const HEADER_CLEAR = 8;

/**
 * `wanted` (tails across, times the drawing's sign, by id) with no lifeline
 * that lands between others nearer its neighbour than the layout would
 * stand them: one moved whose neighbours in drawing `order` are not the
 * ones it had at `start`. From the first lifeline moved on, a tail that
 * would come nearer the one before it than their gap in `auto` (where the
 * layout puts each tail with no room, times the sign: the column spacing
 * of `layout/sequence`, with each message label fitting), where either is
 * such a lifeline, stands that gap from it, and
 * every lifeline after it that stays moves along by as much, as room
 * before it moves them; the lifelines before the first moved stay. A
 * lifeline slid along between the same neighbours keeps the place it is
 * asked, as room a person gives does. Header sizes come from `laid`, and
 * only their extents across count: a header raised or lowered keeps its
 * column, as if every header stood on one row. Lifelines moved as one `block` go along whole, keeping their own
 * spacing, and are kept clear at both ends of the block whether they
 * passed a lifeline or not: by `HEADER_CLEAR` between headers where their
 * neighbours are the same, by the layout's gap where they are not.
 */
function clearHeaders(
  start: SpacedStart,
  order: readonly Id[],
  moved: ReadonlySet<Id>,
  wanted: Map<Id, number>,
  laid: Geometry,
  auto: ReadonlyMap<Id, number>,
  ask: LifelineAsk
): void {
  const boxes = new Map(laid.nodes.map(b => [b.id, b]));
  const was = [...start.stems.keys()];
  const beside = (list: readonly Id[], k: Id): string => {
    const i = list.indexOf(k);
    return `${list[i - 1] ?? ''}\n${list[i + 1] ?? ''}`;
  };
  const landed = new Set(
    [...moved].filter(k => beside(order, k) !== beside(was, k))
  );
  // One block keeps its own spacing and goes along whole, and is never
  // left over the header of a lifeline beside it, passed or not.
  const rigid = ask.block === true;
  if (landed.size === 0 && !rigid) return;
  const first = order.findIndex(k => moved.has(k));
  // How far the lifelines that stay, and the block, have been moved along.
  let push = 0;
  let along = 0;
  for (let i = Math.max(1, first); i < order.length; i++) {
    const a = order[i - 1] as Id;
    const b = order[i] as Id;
    const pa = boxes.get(a);
    const pb = boxes.get(b);
    const wa = wanted.get(a);
    const wb = wanted.get(b);
    if (!pa || !pb || wa === undefined || wb === undefined) continue;
    let at = !moved.has(b) ? wb + push : rigid ? wb + along : wb;
    const ga = auto.get(a);
    const gb = auto.get(b);
    const clear = (pa.w + pb.w) / 2 + HEADER_CLEAR;
    const passed = landed.has(a) || landed.has(b);
    const least = passed
      ? Math.max(clear, ga !== undefined && gb !== undefined ? gb - ga : 0)
      : clear;
    // A block is kept clear at its two ends only.
    const asked = rigid ? moved.has(a) !== moved.has(b) : passed;
    if (asked && at - wa < least) {
      if (!moved.has(b)) push += wa + least - at;
      else if (rigid) along += wa + least - at;
      at = wa + least;
    }
    wanted.set(b, at);
  }
}

/**
 * The move that puts lifeline `ask.id` where it is asked, from the unit as
 * it stands once `before` has run: its turn read from where its tail lands
 * among the tails drawn at `start`, its room and its neighbours' so every
 * other tail stays where it was drawn, its drop, and the diagram's corner
 * so the first lifeline that stays keeps its place on the canvas. With
 * `ask.others` those lifelines go across by as much, as `moveLifeline`'s
 * `others`: each takes the turn its own tail lands at, and the lifelines
 * between them stay where they are drawn. Null when the diagram cannot be
 * laid out at once.
 */
export function placeLifeline(
  ctx: PlaceContext,
  start: SpacedStart,
  ask: LifelineAsk,
  pick?: SeatPick,
  before: readonly LandingRun[] = []
): LifelinePlace | null {
  const sign = start.rtl ? -1 : 1;
  const taken = (ask.others ?? []).filter(
    o => o.id !== ask.id && start.stems.has(o.id)
  );
  const moved = new Set([ask.id, ...taken.map(o => o.id)]);
  const from = start.stems.get(ask.id);
  let asked = ask.x;
  let index: number;
  let rest: { id: Id; index: number; drop?: number | null }[] = [];
  if (taken.length === 0 || from === undefined) {
    const turn = turnAt(start, ask.id, ask.x);
    asked = turn.x;
    index = turn.index;
  } else {
    const base = before.length > 0 ? ctx.after(before) : ctx.doc;
    if (!base) return null;
    // One block goes where it is asked, its headers kept clear afterwards;
    // lifelines taken each on their own stay clear of the tails that stay.
    const dx = ask.block
      ? ask.x - from
      : togetherBy(start, moved, ask.x - from);
    asked = from + dx;
    // Every tail where it is wanted, in the order that draws them.
    const was = [...start.stems.keys()];
    const order = ask.block
      ? blockOrder(start, moved, dx)
      : was
          .map((id, k) => {
            const x = start.stems.get(id) as number;
            return { id, k, x: sign * (moved.has(id) ? x + dx : x) };
          })
          .sort((a, b) => a.x - b.x || a.k - b.k)
          .map(p => p.id);
    const turns = turnsFor(
      lifelinesOf(base).map(l => l.id),
      order,
      moved,
      ask.id
    );
    index = turns[0]?.index ?? 0;
    rest = turns.slice(1).map(t => {
      const drop = taken.find(o => o.id === t.id)?.drop;
      return { ...t, ...(drop !== undefined ? { drop } : {}) };
    });
  }
  const others = rest.length > 0 ? { others: rest } : {};
  const turned = ctx.after([
    ...before,
    run('moveLifeline', { id: ask.id, index, ...others }),
  ]);
  if (!turned) return null;
  const fresh = ctx.layout(unspaced(turned));
  if (!fresh) return null;
  const auto = new Map<Id, number>();
  for (const b of fresh.nodes)
    if (start.stems.has(b.id)) auto.set(b.id, sign * (b.x + b.w / 2));
  // Its own place: as far from the lifeline before it as the layout would
  // put it.
  const lifelines = lifelinesOf(turned);
  const order = lifelines.map(l => l.id);
  const at = order.indexOf(ask.id);
  const prev = order[at - 1];
  const seat =
    prev === undefined || moved.size > 1
      ? null
      : sign *
        (sign * (start.stems.get(prev) as number) +
          (auto.get(ask.id) as number) -
          (auto.get(prev) as number));
  const picked = pick ? pick(asked, seat) : { x: asked, automatic: false };
  let x = picked.x;
  const dx = from === undefined ? 0 : x - from;
  const wanted = new Map<Id, number>();
  for (const [k, v] of start.stems)
    wanted.set(k, sign * (k === ask.id ? x : moved.has(k) ? v + dx : v));
  clearHeaders(start, order, moved, wanted, fresh, auto, ask);
  x = sign * (wanted.get(ask.id) as number);
  const rooms = rowRooms(
    lifelines,
    auto,
    wanted,
    false,
    picked.automatic ? ask.id : undefined
  );
  const args: LifelineArgs = {
    id: ask.id,
    index,
    rooms,
    ...(ask.drop !== undefined ? { drop: ask.drop } : {}),
    ...others,
  };
  const corner = ctx.origin;
  if (!corner) return { args, x, seat };
  // The corner: the first lifeline that stays holds still, or with no
  // other the moved one stands where it is asked.
  const after = ctx.after([...before, run('moveLifeline', args)]);
  const laid = after && ctx.layout(after);
  if (!laid) return { args, x, seat };
  const anchor = order.find(k => !moved.has(k)) ?? ask.id;
  const box = laid.nodes.find(b => b.id === anchor);
  if (!box) return { args, x, seat };
  const want: Point =
    anchor === ask.id
      ? {
          x,
          y:
            ask.drop === undefined
              ? (start.tops.get(ask.id) as number)
              : start.row + (ask.drop ?? 0),
        }
      : {
          x: sign * (wanted.get(anchor) as number),
          y: start.tops.get(anchor) as number,
        };
  args.origin = {
    x: corner.x + Math.round(want.x - (box.x + box.w / 2)),
    y: corner.y + Math.round(want.y - box.y),
  };
  return { args, x, seat };
}

/**
 * What turns a sequence diagram whose every lifeline and message holds a
 * place into one spaced by room, kept as it was drawn at `start`: the
 * command `keepDrawnSpacing` with what it needs, to run first in a hand
 * move, so the two are one undo step named by the move. Where the layout
 * puts each part with no place comes from laying the diagram out bare,
 * and then with the lifelines' room and drops. Null when there is nothing
 * to turn, or the diagram cannot be laid out at once.
 */
export function spacingRun(
  ctx: PlaceContext,
  start: KindStart,
  spaced: SpacedStart
): LandingRun | null {
  const doc = ctx.doc;
  const lifelines = lifelinesOf(doc);
  const messages = messagesOf(doc);
  const anchor = lifelines[0]?.id;
  if (anchor === undefined) return null;
  const placed =
    lifelines.every(l => l.x !== undefined && l.y !== undefined) &&
    messages.every(m => m.hidden || m.y !== undefined);
  if (!placed) return null;
  const heads = new Set(lifelines.map(l => l.id));
  const lined = new Set(messages.map(m => m.id));
  // Every place and room taken out: the layout's own drawing.
  const bare: DiagramDoc = {
    ...doc,
    nodes: doc.nodes.map(n => {
      if (!heads.has(n.id)) return n;
      const { x: _x, y: _y, room: _r, drop: _d, ...rest } = n;
      return rest;
    }),
    edges: doc.edges.map(e => {
      if (!lined.has(e.id)) return e;
      const { y: _y, room: _r, ...rest } = e;
      return rest;
    }),
  };
  const stems = Object.fromEntries(spaced.stems);
  const drops: Record<Id, number> = {};
  for (const l of lifelines)
    drops[l.id] = (spaced.tops.get(l.id) ?? spaced.row) - spaced.row;
  const fresh = ctx.layout(unspaced(bare));
  if (!fresh) return null;
  const auto: Record<Id, number> = {};
  for (const b of fresh.nodes) if (heads.has(b.id)) auto[b.id] = b.x + b.w / 2;
  // The messages' own rows, under headers spaced as they will be.
  const args = { id: anchor, stems, auto, drops };
  const headers = ctx.after(run('keepDrawnSpacing', args));
  if (!headers || headers === doc) return null;
  const laid = ctx.layout(headers);
  if (!laid) return null;
  const autoLines: Record<Id, number> = {};
  for (const e of laid.edges) {
    const y = e.points[0]?.y;
    if (lined.has(e.id) && y !== undefined) autoLines[e.id] = y;
  }
  const lines: Record<Id, number> = {};
  for (const m of messages) {
    const y = start.lines.get(m.id)?.[0]?.y;
    if (y !== undefined) lines[m.id] = y;
  }
  return run('keepDrawnSpacing', { ...args, lines, autoLines });
}

/** A fragment of a sequence diagram as drawn when a person took hold of a
 *  message: its box down, and how far it reaches past its first and last
 *  messages' lines. */
interface DrawnFragment {
  id: Id;
  /** The messages it held, in time order. */
  members: readonly Id[];
  /** How far its top is above its first message's line. */
  open: number;
  /** How far its bottom is below its last message's line. */
  close: number;
}

/** A sequence diagram as it was drawn when a person took hold of one or
 *  more of its messages. */
export interface MessageStart {
  /** Each drawn message's line, by id, in time order. */
  lines: ReadonlyMap<Id, number>;
  /** Its fragments that cover messages. */
  fragments: readonly DrawnFragment[];
  /** Its first lifeline, and where its header's corner was, which the
   *  diagram's corner keeps still. */
  anchor: { id: Id; x: number; y: number } | null;
  /** Its bars, notes and fragments that covered two messages or more,
   *  with the messages each covered, in time order, and for a fragment
   *  the message each later section started at. */
  ranges: readonly {
    id: Id;
    members: readonly Id[];
    sections: readonly Id[];
  }[];
}

/** Every message of `doc` by its index as the ranges count them. */
function messageIndex(doc: DiagramDoc): Id[] {
  return doc.edges.filter(e => e.variant === 'message').map(e => e.id);
}

/** Where the messages of a diagram were drawn at `start`. */
export function messageStart(start: KindStart): MessageStart {
  const doc = start.doc;
  const lines = new Map<Id, number>();
  for (const m of messagesOf(doc)) {
    const y = start.lines.get(m.id)?.[0]?.y;
    if (y !== undefined) lines.set(m.id, y);
  }
  const all = messageIndex(doc);
  const fragments: DrawnFragment[] = [];
  for (const n of doc.nodes) {
    if (n.shape !== 'fragment' || !n.messageRange) continue;
    const first = lines.get(all[n.messageRange.from] ?? '');
    const last = lines.get(all[n.messageRange.to] ?? '');
    const b = start.boxes.get(n.id);
    if (first === undefined || last === undefined || !b) continue;
    fragments.push({
      id: n.id,
      members: all.slice(n.messageRange.from, n.messageRange.to + 1),
      open: first - b.y,
      close: b.y + b.h - last,
    });
  }
  const ranges: MessageStart['ranges'][number][] = [];
  for (const n of doc.nodes) {
    const r = n.messageRange;
    if (!r || r.to <= r.from || r.to >= all.length) continue;
    ranges.push({
      id: n.id,
      members: all.slice(r.from, r.to + 1),
      sections: (n.branches ?? []).map(x => all[x.at] ?? ''),
    });
  }
  const head = lifelinesOf(doc)[0];
  const b = head && start.boxes.get(head.id);
  return {
    lines,
    fragments,
    anchor: head && b ? { id: head.id, x: b.x, y: b.y } : null,
    ranges,
  };
}

/** What a person asks of messages: those in `ids` moved down by `dy` (up
 *  when below zero), `lead` the one the pointer holds. */
export interface MessageAsk {
  lead: Id;
  ids: readonly Id[];
  dy: number;
}

/** Given where the held message's line is asked to be, its automatic place
 *  there, and the lines of the messages that stay, where it goes: `seat`
 *  when it takes its automatic place (and gives its room back), `level`
 *  when it is held level with another's line. */
export type LinePick = (
  y: number,
  seat: number,
  others: readonly number[]
) => { y: number; seat: boolean; level: boolean };

/** The arguments of `moveMessage` the placing gives. */
export interface MessageArgs {
  id: Id;
  index?: number;
  others?: { id: Id; index: number }[];
  rooms?: Record<Id, number | null>;
  fragments?: Record<Id, 'in' | 'out'>;
  ranges?: Record<Id, { from: Id; to: Id; sections?: readonly Id[] }>;
  origin?: Point;
}

/** What `placeMessages` gives: the move's arguments, where the held
 *  message's line is drawn, its automatic place, whether it took that
 *  place or is level with another, and the fragments it joins and
 *  leaves. */
export interface MessagePlace {
  args: MessageArgs;
  y: number;
  seat: number;
  automatic: boolean;
  level: boolean;
  joined: Id[];
  left: Id[];
  /** Where the held message's line is held because time would run
   *  backwards above it: below the message before it, or below the
   *  headers (null) when it is the first. Absent: it is not held. */
  held?: { below: Id | null };
}

/** The diagram's messages in their new time order: by where each is
 *  wanted, those level keeping the order they were drawn in. */
function newOrder(start: MessageStart, wanted: ReadonlyMap<Id, number>): Id[] {
  const was = [...start.lines.keys()];
  return was
    .map((id, k) => ({ id, k, y: wanted.get(id) as number }))
    .sort((a, b) => a.y - b.y || a.k - b.k)
    .map(p => p.id);
}

/** The turns that take the messages of `now` (in time order) to `order`,
 *  one for each message in `moved`: each, in `order`'s order, put just
 *  after the last message that comes before it there. */
function turnsTo(
  now: readonly Id[],
  order: readonly Id[],
  moved: ReadonlySet<Id>
): { id: Id; index: number }[] {
  const rank = new Map(order.map((id, k) => [id, k]));
  const list = [...now];
  const out: { id: Id; index: number }[] = [];
  for (const id of order) {
    if (!moved.has(id)) continue;
    const from = list.indexOf(id);
    list.splice(from, 1);
    const r = rank.get(id) as number;
    let at = 0;
    list.forEach((x, k) => {
      const before = rank.get(x);
      if (before !== undefined && before < r) at = k + 1;
    });
    list.splice(at, 0, id);
    out.push({ id, index: at });
  }
  return out;
}

/** `doc` with no room above any message, for the layout's own lines. */
function withoutMessageRoom(doc: DiagramDoc, ids: ReadonlySet<Id>): DiagramDoc {
  return {
    ...doc,
    edges: doc.edges.map(e => {
      if (!ids.has(e.id) || e.room === undefined) return e;
      const { room: _r, ...rest } = e;
      return rest;
    }),
  };
}

/** Each message's line in a drawing, by id. */
function linesOf(drawing: Geometry, ids: ReadonlySet<Id>): Map<Id, number> {
  const out = new Map<Id, number>();
  for (const e of drawing.edges) {
    const y = e.points[0]?.y;
    if (ids.has(e.id) && y !== undefined) out.set(e.id, y);
  }
  return out;
}

/** Whether a message at its place in time in `doc`, its line at `y`,
 *  is inside each fragment it stands at the edge of, by the edges of their
 *  boxes as drawn at `start` without it: inside one that ended just
 *  before it while above its old bottom, or one that started just after
 *  it while below its old top. */
function fragmentsHolding(
  doc: DiagramDoc,
  start: MessageStart,
  id: Id,
  y: number
): Map<Id, boolean> {
  const all = messageIndex(doc);
  const t = all.indexOf(id);
  const prev = all[t - 1];
  const next = all[t + 1];
  const out = new Map<Id, boolean>();
  for (const f of start.fragments) {
    const rest = f.members.filter(m => m !== id);
    const last = rest.at(-1);
    const first = rest[0];
    if (last !== undefined && last === prev) {
      const line = start.lines.get(prev);
      if (line !== undefined) out.set(f.id, y < line + f.close);
    } else if (first !== undefined && first === next) {
      const line = start.lines.get(next);
      if (line !== undefined) out.set(f.id, y > line - f.open);
    }
  }
  return out;
}

/**
 * The move that puts the messages `ask` names where they are asked, from
 * the unit as it stands once `before` has run: their turns read from
 * where their lines land among the lines drawn at `start` by where the
 * pointer is (a pointer level with another line keeps the order they were
 * drawn in, and a pull to a line never changes the turn), the room that
 * puts them there and keeps every other line where it was drawn, the
 * fragments a single message joins or leaves at their edges, and the
 * diagram's corner. A line is never drawn above the one before it, nor
 * above what comes between them, and is held there. Null when the diagram
 * cannot be laid out at once.
 */
export function placeMessages(
  ctx: PlaceContext,
  start: MessageStart,
  ask: MessageAsk,
  pick?: LinePick,
  before: readonly LandingRun[] = []
): MessagePlace | null {
  const base = before.length > 0 ? ctx.after(before) : ctx.doc;
  const lead = start.lines.get(ask.lead);
  if (!base || lead === undefined) return null;
  const now = messagesOf(base).map(m => m.id);
  if (!now.includes(ask.lead)) return null;
  const moved = new Set(ask.ids.filter(id => start.lines.has(id)));
  moved.add(ask.lead);
  const ids = new Set(now);
  const movedBy = (args: MessageArgs): DiagramDoc =>
    ctx.after([...before, run('moveMessage', args)]) ?? base;
  const wantedAt = (dy: number) => {
    const out = new Map<Id, number>();
    for (const [k, y] of start.lines) out.set(k, moved.has(k) ? y + dy : y);
    return out;
  };
  // The turns are read where the pointer is, never where a pull takes the
  // line: a line pulled level with another keeps the side of it the
  // pointer is on, so the turn changes once, where the pointer crosses.
  const order = newOrder(start, wantedAt(ask.dy));
  /** The move to the turns `order` gives, with the fragments a single
   *  message at `y` joins or leaves. */
  const turned = (y: number) => {
    const turns = turnsTo(now, order, moved);
    const rest = now.filter(k => k !== ask.lead);
    // A single message goes before the message that follows it there.
    const after = order[order.indexOf(ask.lead) + 1];
    const index = after === undefined ? rest.length : rest.indexOf(after);
    const args: MessageArgs =
      moved.size === 1
        ? { id: ask.lead, index }
        : { id: ask.lead, others: turns };
    // What covered only messages in hand at the press goes with them.
    if (moved.size > 1) {
      const held = start.ranges.filter(r => r.members.every(m => moved.has(m)));
      if (held.length > 0)
        args.ranges = Object.fromEntries(
          held.map(r => [
            r.id,
            {
              from: r.members[0] as Id,
              to: r.members.at(-1) as Id,
              ...(r.sections.length > 0 ? { sections: r.sections } : {}),
            },
          ])
        );
    }
    let d = movedBy(args);
    const holding = new Map<Id, boolean>();
    if (moved.size === 1) {
      const fragments: Record<Id, 'in' | 'out'> = {};
      const t = messageIndex(d).indexOf(ask.lead);
      for (const [f, inside] of fragmentsHolding(d, start, ask.lead, y)) {
        holding.set(f, inside);
        const r = d.nodes.find(n => n.id === f)?.messageRange;
        const held = r !== undefined && r.from <= t && t <= r.to;
        if (held !== inside) fragments[f] = inside ? 'in' : 'out';
      }
      if (Object.keys(fragments).length > 0) {
        args.fragments = fragments;
        d = movedBy(args);
      }
    }
    return { args, doc: d, holding };
  };
  let dy = ask.dy;
  let wanted = wantedAt(dy);
  let step = turned(lead + dy);
  const fresh = ctx.layout(withoutMessageRoom(step.doc, ids));
  if (!fresh) return null;
  let auto = linesOf(fresh, ids);
  // Its automatic place: as far below the message before it as the layout
  // would put it.
  const at = order.indexOf(ask.lead);
  const prior = order[at - 1];
  const own = auto.get(ask.lead) ?? lead;
  const seat =
    prior === undefined
      ? own
      : (wanted.get(prior) as number) + own - (auto.get(prior) ?? own);
  const others = [...start.lines]
    .filter(([k]) => !moved.has(k))
    .map(([, y]) => y);
  const picked = pick
    ? pick(lead + dy, seat, others)
    : { y: lead + dy, seat: false, level: false };
  if (picked.y !== lead + dy) {
    dy = picked.y - lead;
    wanted = wantedAt(dy);
    const was = JSON.stringify(step.args);
    step = turned(picked.y);
    // Pulled into or out of a fragment: the layout's own lines change.
    if (JSON.stringify(step.args) !== was) {
      const again = ctx.layout(withoutMessageRoom(step.doc, ids));
      if (!again) return null;
      auto = linesOf(again, ids);
    }
  }
  const solve = (w: ReadonlyMap<Id, number>): MessageArgs => {
    const shown = messagesOf(step.doc).filter(
      m => auto.has(m.id) && w.has(m.id)
    );
    const rooms = rowRooms(
      shown,
      auto,
      w,
      true,
      picked.seat ? ask.lead : undefined
    );
    return { ...step.args, rooms };
  };
  let args = solve(wanted);
  let laid = ctx.layout(movedBy(args));
  let y = picked.y;
  // Held where time would run backwards: what it moved stays as drawn.
  const drawn = laid && linesOf(laid, ids).get(ask.lead);
  const held = laid && drawn !== undefined && drawn > y + 0.5;
  if (held) {
    dy += drawn - y;
    y = drawn;
    wanted = wantedAt(dy);
    args = solve(wanted);
    laid = ctx.layout(movedBy(args));
  }
  const corner = ctx.origin;
  const box = start.anchor && laid?.nodes.find(b => b.id === start.anchor?.id);
  if (box && start.anchor && corner) {
    const origin = {
      x: corner.x + Math.round(start.anchor.x - box.x),
      y: corner.y + Math.round(start.anchor.y - box.y),
    };
    if (origin.x !== corner.x || origin.y !== corner.y) args.origin = origin;
  }
  // Joined and left, against what held it when it was taken hold of.
  const joined: Id[] = [];
  const left: Id[] = [];
  for (const [f, inside] of step.holding) {
    const was = start.fragments
      .find(x => x.id === f)
      ?.members.includes(ask.lead);
    if (inside && !was) joined.push(f);
    else if (!inside && was) left.push(f);
  }
  return {
    args,
    y,
    seat,
    automatic: picked.seat,
    level: picked.level,
    joined,
    left,
    ...(held ? { held: { below: prior ?? null } } : {}),
  };
}

/** The arguments of `addMessage` the placing reads and gives. */
export interface NewMessageArgs {
  from: Id;
  to: Id;
  index: number;
  edge?: { id?: Id; loopSide?: 'left' | 'right' };
  rooms?: Record<Id, number | null>;
}

/**
 * The message `args` adds, at the height `y` when there is room for it
 * there: below the message before it by at least the layout's own row,
 * and above the message after it by as much. It is then given the room
 * that draws it there, and the message after it the room that keeps that
 * one where it was drawn. Otherwise null: `args` as given add it on the
 * next row, and what follows moves down. Null too when the diagram cannot
 * be laid out at once.
 */
export function placeNewMessage(
  ctx: PlaceContext,
  start: MessageStart,
  args: NewMessageArgs,
  y: number
): NewMessageArgs | null {
  const trial = ctx.after(run('addMessage', args));
  if (!trial) return null;
  const had = new Set(ctx.doc.edges.map(e => e.id));
  const id = trial.edges.find(e => !had.has(e.id))?.id;
  if (id === undefined) return null;
  const messages = messagesOf(trial);
  const ids = new Set(messages.map(m => m.id));
  const fresh = ctx.layout(withoutMessageRoom(trial, ids));
  if (!fresh) return null;
  const auto = linesOf(fresh, ids);
  const order = messages.map(m => m.id);
  const at = order.indexOf(id);
  const own = auto.get(id);
  if (own === undefined) return null;
  const prev = order[at - 1];
  const next = order[at + 1];
  const seat =
    prev === undefined
      ? own
      : (start.lines.get(prev) ?? own) + own - (auto.get(prev) ?? own);
  const below = next === undefined ? undefined : start.lines.get(next);
  const row = next === undefined ? 0 : (auto.get(next) ?? own) - own;
  if (y <= seat || (below !== undefined && y + row > below)) return null;
  const wanted = new Map(start.lines);
  wanted.set(id, Math.round(y));
  const shown = messages.filter(m => auto.has(m.id) && wanted.has(m.id));
  const rooms = rowRooms(shown, auto, wanted, true);
  return { ...args, edge: { ...args.edge, id }, rooms };
}
