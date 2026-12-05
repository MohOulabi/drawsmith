/* The parts of a sequence diagram pinned to a lifeline, moved by hand
   through the sequence kind: an activation bar dragged along its lifeline
   or onto another, its ends dragged from message to message, and a note
   dragged to another lifeline, another side or another place in time, and
   sized by the squares round it. Where each is drawn stays the layout's:
   a landing here names the messages and the lifeline a part is pinned to,
   and the built-in commands (`moveActivation`, `resizeActivation`,
   `moveNote`, `addNote`, `addActivation`, `resize`) write them. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Point,
} from '../../model/types';
import type { KindHandle, KindThing } from '../look';
import type {
  KindContext,
  KindStart,
  Landing,
  LandingRun,
  Move,
  Pointer,
  Way,
} from '../moves';
import { lifelinesOf, messagesOf } from './sequence-place';
import {
  across,
  laidOutNow,
  lifelineAt,
  middle,
  placeAt,
  rows,
  say,
  stopWords,
  wordsOf,
} from './sequence-read';

/** How near a lifeline's tail, in the diagram's units, the middle of a
 *  note is to be over it and not beside it. */
const OVER_REACH = 36;
/** How far, in screen pixels, a note goes across before it leaves the
 *  lifeline and the side it has. */
const SIDE_SLOP = 4;

/** The messages of `doc` as the document counts them: what a part's
 *  `messageRange` indexes. */
export function counted(doc: DiagramDoc): DiagramEdge[] {
  return doc.edges.filter(e => e.variant === 'message');
}

/** Whether `n` is an activation bar of `doc`. */
function barIn(doc: DiagramDoc, n: DiagramNode | undefined): boolean {
  return (
    n !== undefined &&
    n.lifeline !== undefined &&
    n.messageRange !== undefined &&
    n.shape !== 'note' &&
    n.shape !== 'fragment' &&
    n.shape !== 'lifeline' &&
    lifelinesOf(doc).some(l => l.id === n.lifeline)
  );
}

/** Whether `id` is an activation bar of the unit. */
export function isBar(ctx: KindContext, id: Id): boolean {
  return barIn(ctx.doc, ctx.node(id));
}

/** Whether `id` is a note of the unit pinned to one of its lifelines. */
export function isNote(ctx: KindContext, id: Id): boolean {
  const n = ctx.node(id);
  return (
    n?.shape === 'note' &&
    n.messageRange !== undefined &&
    lifelinesOf(ctx.doc).some(l => l.id === n.lifeline)
  );
}

/** One message as drawn at the press: its line's height and its turn. */
export interface Row {
  id: Id;
  y: number;
  turn: number;
}

/** Each message of the diagram drawn at `start`, in time order. */
export function drawnRows(start: KindStart): Row[] {
  const out: Row[] = [];
  messagesOf(start.doc).forEach((m, turn) => {
    const y = start.lines.get(m.id)?.[0]?.y;
    if (y !== undefined) out.push({ id: m.id, y, turn });
  });
  return out;
}

/** The row whose line is nearest the height `y`. */
export function nearestRow(list: readonly Row[], y: number): Row | undefined {
  let best: Row | undefined;
  for (const r of list)
    if (!best || Math.abs(r.y - y) < Math.abs(best.y - y)) best = r;
  return best;
}

/** The rows of the first and the last message `node` covers. */
function endsOf(
  doc: DiagramDoc,
  list: readonly Row[],
  node: DiagramNode | undefined
): { from: Row; to: Row } | undefined {
  const r = node?.messageRange;
  if (!r) return undefined;
  const all = counted(doc);
  const from = list.find(x => x.id === all[r.from]?.id);
  const to = list.find(x => x.id === all[r.to]?.id);
  return from && to ? { from, to } : undefined;
}

/** A part moved live where its diagram is laid out at once. */
export function liveNow(ctx: KindContext): boolean {
  return laidOutNow(ctx);
}

function run(command: string, args: unknown): LandingRun {
  return { command, args };
}

/** The words of message `id`, or which message it is when it has none. */
function messageWords(ctx: KindContext, doc: DiagramDoc, id: Id): string {
  const n = messagesOf(doc).findIndex(m => m.id === id) + 1;
  return wordsOf(doc, id) || say(ctx, 'messageN', { n: ctx.number(n) });
}

/** What is said of the messages a bar now covers. */
function coverWords(ctx: KindContext, doc: DiagramDoc, from: Id, to: Id) {
  return from === to
    ? say(ctx, 'barCoversOne', { name: messageWords(ctx, doc, from) })
    : say(ctx, 'barCovers', {
        from: messageWords(ctx, doc, from),
        to: messageWords(ctx, doc, to),
      });
}

// Activation bars.

/**
 * An activation bar dragged by its body. Up and down, both its ends step
 * from message to message, so it covers as many as it did; onto another
 * lifeline, it moves there; let go off every lifeline, it goes back where
 * it was. Other selected bars step as far with it. Up and Down move a bar
 * one message earlier or later, and with Shift its bottom end alone.
 */
export const activation: Move = {
  of: (el, ctx) => isBar(ctx, el.id),
  needs: ['move'],
  live: liveNow,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const doc = ctx.start.doc;
    const list = drawnRows(ctx.start);
    const node = doc.nodes.find(n => n.id === id);
    const was = endsOf(doc, list, node);
    const home = node?.lifeline;
    if (!node || !was || home === undefined) return null;
    const back = (all: readonly Id[]): LandingRun[] =>
      all.flatMap(k => {
        const n = doc.nodes.find(x => x.id === k);
        const e = endsOf(doc, list, n);
        return n?.lifeline !== undefined && e
          ? [
              run('moveActivation', {
                id: k,
                lifeline: n.lifeline,
                from: e.from.id,
              }),
            ]
          : [];
      });
    const over = lifelineAt(doc, ctx.start.boxes, pointer.at, pointer.px);
    if (over === undefined) return { run: back(ids) };
    if (over !== home && ctx.locked(over))
      return { run: back(ids), into: over, also: say(ctx, 'locked') };
    const near = nearestRow(list, was.from.y + pointer.by.y);
    if (!near) return null;
    // Every bar steps as many messages as the one in hand, and none past
    // the last message it can still cover whole.
    const span = (e: { from: Row; to: Row }) => e.to.turn - e.from.turn;
    const last = list.length - 1;
    let by = list.indexOf(near) - list.indexOf(was.from);
    const runs: LandingRun[] = [];
    const moved = ids.flatMap(k => {
      const e = endsOf(
        doc,
        list,
        doc.nodes.find(x => x.id === k)
      );
      return e ? [{ id: k, e }] : [];
    });
    for (const m of moved) {
      const at = list.indexOf(m.e.from);
      by = Math.max(-at, Math.min(by, last - span(m.e) - at));
    }
    let also: string | undefined;
    for (const m of moved) {
      const to = list[list.indexOf(m.e.from) + by];
      if (!to) continue;
      const end = list[list.indexOf(m.e.to) + by];
      if (m.id === id && end && by !== 0)
        also = coverWords(ctx, doc, to.id, end.id);
      runs.push(
        run('moveActivation', {
          id: m.id,
          from: to.id,
          ...(m.id === id ? { lifeline: over } : {}),
        })
      );
    }
    return {
      run: runs,
      ...(over !== home ? { into: over } : {}),
      ...(also !== undefined ? { also } : {}),
    };
  },
  step(ctx, ids, way, far) {
    const id = ids[0] as Id;
    if (ids.length !== 1 || way === 'left' || way === 'right') return null;
    return barStep(ctx, id, way, far ? 'to' : 'both');
  },
};

/** One press of Up or Down for bar `id`: both its ends, or one of them,
 *  a message earlier or later. Null where there is none to go to, or the
 *  end would pass the other. */
function barStep(
  ctx: KindContext,
  id: Id,
  way: Way,
  end: 'both' | 'from' | 'to'
): Landing | null {
  const all = counted(ctx.doc);
  const turns = messagesOf(ctx.doc);
  const r = ctx.node(id)?.messageRange;
  if (!r || (way !== 'up' && way !== 'down')) return null;
  const a = turns.findIndex(m => m.id === all[r.from]?.id);
  const b = turns.findIndex(m => m.id === all[r.to]?.id);
  const d = way === 'down' ? 1 : -1;
  if (a < 0 || b < 0) return null;
  if (end === 'both') {
    const to = turns[a + d];
    const last = turns[b + d];
    if (!to || !last) return null;
    return {
      run: run('moveActivation', { id, from: to.id }),
      word: coverWords(ctx, ctx.doc, to.id, last.id),
    };
  }
  const at = (end === 'from' ? a : b) + d;
  const to = turns[at];
  const stays = turns[end === 'from' ? b : a];
  if (!to || !stays || (end === 'from' ? at > b : at < a)) return null;
  return {
    run: run('resizeActivation', { id, [end]: to.id }),
    word:
      end === 'from'
        ? coverWords(ctx, ctx.doc, to.id, stays.id)
        : coverWords(ctx, ctx.doc, stays.id, to.id),
  };
}

/**
 * One end of an activation bar dragged by the handle there: it steps from
 * message to message as the pointer passes them, the message it would
 * take outlined, and stops at the bar's other end. The arrows move the
 * end the keys are on, and the chord that grows a node its bottom end.
 */
export const activationEnd: Move = {
  of: (el, ctx) => isBar(ctx, el.id),
  grip: 'barEnd',
  needs: ['resize'],
  live: liveNow,
  cursor: 'ns-resize',
  oneAxis: false,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const doc = ctx.start.doc;
    const list = drawnRows(ctx.start);
    const was = endsOf(
      doc,
      list,
      doc.nodes.find(n => n.id === id)
    );
    const near = nearestRow(list, pointer.at.y);
    if (!was || !near) return null;
    const top = ctx.handle === 'barTop';
    const other = top ? was.to : was.from;
    const past = top ? near.turn > other.turn : near.turn < other.turn;
    const at = past ? other : near;
    const x = middle(ctx.start.boxes.get(id) ?? { x: 0, y: 0, w: 0, h: 0 });
    const word = past ? stopWords(ctx, other.id) : undefined;
    return {
      run: run('resizeActivation', { id, [top ? 'from' : 'to']: at.id }),
      into: at.id,
      also: top
        ? coverWords(ctx, doc, at.id, other.id)
        : coverWords(ctx, doc, other.id, at.id),
      ...(word !== undefined
        ? { stop: { at: { x, y: other.y }, word, axis: 'y' as const } }
        : {}),
    };
  },
  step(ctx, ids, way) {
    if (ids.length !== 1) return null;
    return barStep(
      ctx,
      ids[0] as Id,
      way,
      ctx.handle === 'barTop' ? 'from' : 'to'
    );
  },
};

/** The message a new bar on `lifeline` starts at: the first of its own
 *  that no bar on it covers yet, else its first, else the diagram's. */
function firstFree(ctx: KindContext, lifeline: Id): Id | undefined {
  const all = counted(ctx.doc);
  const own = messagesOf(ctx.doc).filter(
    m => m.from === lifeline || m.to === lifeline
  );
  const covered = new Set<Id>();
  for (const n of ctx.nodes) {
    if (n.lifeline !== lifeline || !barIn(ctx.doc, n)) continue;
    const r = n.messageRange;
    if (r) for (let k = r.from; k <= r.to; k++) covered.add(all[k]?.id ?? '');
  }
  return (own.find(m => !covered.has(m.id)) ?? own[0] ?? messagesOf(ctx.doc)[0])
    ?.id;
}

// Notes.

/** Where a note stands across: on a lifeline, or beside it. */
interface Spot {
  lifeline: Id;
  side: 'left' | 'right' | null;
}

/** The place across a note takes with its middle at `x`: over the
 *  lifeline whose tail is nearest when it is near it, else beside that
 *  lifeline on the side `x` is. */
function spotAt(start: KindStart, x: number): Spot | undefined {
  let best: { id: Id; dx: number } | undefined;
  for (const l of lifelinesOf(start.doc)) {
    const b = start.boxes.get(l.id);
    if (!b) continue;
    const dx = x - middle(b);
    if (!best || Math.abs(dx) < Math.abs(best.dx)) best = { id: l.id, dx };
  }
  if (!best) return undefined;
  return {
    lifeline: best.id,
    side:
      Math.abs(best.dx) <= OVER_REACH ? null : best.dx < 0 ? 'left' : 'right',
  };
}

/** The turn a note of `doc` stands before, among its messages. */
function noteTurn(doc: DiagramDoc, node: DiagramNode): number {
  const all = counted(doc);
  const turns = messagesOf(doc);
  const at = turns.findIndex(
    m => m.id === all[node.messageRange?.to ?? -1]?.id
  );
  return at < 0 ? turns.length : at;
}

/** Which message's fragments a note at height `y`, before the message at
 *  turn `index`, is in: those of the message after it when it is inside a
 *  fragment that starts there, or below one that ended just before. */
function joinsAt(
  start: KindStart,
  index: number,
  y: number
): 'before' | 'after' {
  const all = counted(start.doc);
  const turns = messagesOf(start.doc);
  const turnOf = (k: number) => turns.findIndex(m => m.id === all[k]?.id);
  for (const f of start.doc.nodes) {
    const r = f.messageRange;
    const b = start.boxes.get(f.id);
    if (f.shape !== 'fragment' || !r || !b) continue;
    const a = turnOf(r.from);
    const z = turnOf(r.to);
    if (a < 0 || z < 0) continue;
    const holdsBefore = a <= index - 1 && index - 1 <= z;
    const holdsAfter = a <= index && index <= z;
    if (holdsBefore && !holdsAfter && y > b.y + b.h) return 'after';
    if (holdsAfter && !holdsBefore && y >= b.y) return 'after';
  }
  return 'before';
}

/** What is said of a note's place in time: before the message at turn
 *  `index`, or after the last. */
function timeWords(ctx: KindContext, doc: DiagramDoc, index: number): string {
  const next = messagesOf(doc)[index];
  return next
    ? say(ctx, 'noteBefore', { name: messageWords(ctx, doc, next.id) })
    : say(ctx, 'noteLast');
}

/** What is said of where a note now is. */
function spotWords(ctx: KindContext, spot: Spot): string {
  const name = wordsOf(ctx.doc, spot.lifeline) || say(ctx, 'aLifeline');
  const key =
    spot.side === 'left'
      ? 'noteLeft'
      : spot.side === 'right'
        ? 'noteRight'
        : 'noteOver';
  return say(ctx, key, { name });
}

/**
 * A note dragged by its body: onto another lifeline, beside one on either
 * side, or between other messages, taking each place a note can have as
 * its middle passes it. A rule marks its place in time and the lifeline
 * it would belong to is outlined. A note over two lifelines keeps them
 * and moves in time. Left and Right take a note to the next place across
 * (left of a lifeline, over it, right of it), Up and Down a message
 * earlier or later.
 */
export const note: Move = {
  of: (el, ctx) => isNote(ctx, el.id),
  needs: ['move'],
  live: liveNow,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const doc = ctx.start.doc;
    const was = doc.nodes.find(n => n.id === id);
    const box = ctx.start.boxes.get(id);
    if (!was || !box || was.lifeline === undefined) return null;
    const y = box.y + box.h / 2 + pointer.by.y;
    const home: Spot = { lifeline: was.lifeline, side: was.noteSide ?? null };
    const wide = was.lifelineTo !== undefined;
    const spot =
      wide || Math.abs(pointer.by.x) <= SIDE_SLOP * pointer.px
        ? home
        : (spotAt(ctx.start, middle(box) + pointer.by.x) ?? home);
    const changed = spot.lifeline !== home.lifeline || spot.side !== home.side;
    const place = placeAt(rows(ctx.start), y);
    const stays = place.index === noteTurn(doc, was);
    const r = was.messageRange;
    const joins = stays
      ? r && r.from === r.to && place.index > 0
        ? 'after'
        : 'before'
      : joinsAt(ctx.start, place.index, y);
    const args = {
      id,
      index: place.index,
      joins,
      ...(wide ? {} : { lifeline: spot.lifeline, side: spot.side }),
    };
    if (changed && spot.lifeline !== home.lifeline && ctx.locked(spot.lifeline))
      return {
        run: run('moveNote', { id, ...home, index: noteTurn(doc, was) }),
        into: spot.lifeline,
        also: say(ctx, 'locked'),
      };
    const line = stays ? undefined : across(ctx.start, place.rule);
    const also = [
      ...(changed ? [spotWords(ctx, spot)] : []),
      ...(stays ? [] : [timeWords(ctx, doc, place.index)]),
    ].join(' ');
    return {
      run: run('moveNote', args),
      ...(line ? { line } : {}),
      ...(changed ? { into: spot.lifeline } : {}),
      ...(also ? { also } : {}),
    };
  },
  step(ctx, ids, way) {
    const id = ids[0] as Id;
    const node = ctx.node(id);
    if (ids.length !== 1 || !node || node.lifeline === undefined) return null;
    if (way === 'up' || way === 'down') {
      const at = noteTurn(ctx.doc, node) + (way === 'down' ? 1 : -1);
      if (at < 0 || at > messagesOf(ctx.doc).length) return null;
      return {
        run: run('moveNote', { id, index: at }),
        word: timeWords(ctx, ctx.doc, at),
      };
    }
    if (node.lifelineTo !== undefined) return null;
    // The places across, as drawn from left to right: left of each
    // lifeline, over it, right of it.
    const drawn = lifelinesOf(ctx.doc).map(l => l.id);
    if (ctx.direction === 'RL') drawn.reverse();
    const sides = ['left', null, 'right'] as const;
    const at =
      drawn.indexOf(node.lifeline) * 3 + sides.indexOf(node.noteSide ?? null);
    const next = at + (way === 'right' ? 1 : -1);
    const lifeline = drawn[Math.floor(next / 3)];
    if (at < 0 || next < 0 || lifeline === undefined) return null;
    const spot: Spot = { lifeline, side: sides[next % 3] ?? null };
    return {
      run: run('moveNote', { id, ...spot }),
      word: spotWords(ctx, spot),
    };
  },
};

/** The squares a note is sized by, by where it is pinned: its top is its
 *  row's, and a note beside a lifeline is held against it. */
function sizeHandles(node: DiagramNode): readonly string[] {
  if (node.lifelineTo !== undefined) return ['s'];
  if (node.noteSide === 'right') return ['e', 'se', 's'];
  if (node.noteSide === 'left') return ['w', 'sw', 's'];
  return ['e', 'se', 's', 'sw', 'w'];
}

/** A note's size, never less than its words need at that width. */
function noteSized(
  ctx: KindContext,
  node: DiagramNode,
  box: { x: number; y: number },
  w: number,
  h: number
): LandingRun {
  const width = Math.max(1, Math.round(w));
  const low = ctx.least(node, width);
  const fit = Math.max(width, Math.ceil(low.w));
  return run('resize', {
    id: node.id,
    box: {
      x: box.x,
      y: box.y,
      w: fit,
      h: Math.max(Math.round(h), Math.ceil(ctx.least(node, fit).h)),
    },
  });
}

/**
 * A note sized by the squares round it, live: the side or corner in hand
 * follows the pointer, a note over a lifeline growing as far on its other
 * side so it stays over it, and never smaller than its words need, which
 * wrap. Its place stays the layout's. The chord that grows a node makes
 * it wider with Right, narrower with Left, taller with Down and shorter
 * with Up.
 */
export const noteSize: Move = {
  of: (el, ctx) => isNote(ctx, el.id),
  grip: 'noteSize',
  needs: ['resize'],
  live: liveNow,
  keys: 'resize',
  oneAxis: false,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const node = ctx.start.doc.nodes.find(n => n.id === id);
    const box = ctx.start.boxes.get(id);
    const handle = ctx.handle ?? 'se';
    if (!node || !box) return null;
    // A note over a lifeline is centred on it: both sides grow.
    const both = node.noteSide === undefined ? 2 : 1;
    const dx = handle.includes('e')
      ? pointer.by.x
      : handle.includes('w')
        ? -pointer.by.x
        : 0;
    const dy = handle.includes('s') ? pointer.by.y : 0;
    const kept = ctx.memo as { moved?: boolean };
    if (dx !== 0 || dy !== 0) kept.moved = true;
    if (!kept.moved) return {};
    return { run: noteSized(ctx, node, box, box.w + both * dx, box.h + dy) };
  },
  step(ctx, ids, way, _far, by) {
    const id = ids[0] as Id;
    const node = ctx.node(id);
    const box = ctx.boxes.get(id);
    if (ids.length !== 1 || !node || !box) return null;
    const w0 = node.w ?? box.w;
    const h0 = node.h ?? box.h;
    const w = w0 + (way === 'right' ? by : way === 'left' ? -by : 0);
    const h = h0 + (way === 'down' ? by : way === 'up' ? -by : 0);
    const sized = noteSized(ctx, node, box, w, h);
    const got = (sized.args as { box: { w: number; h: number } }).box;
    return got.w === w0 && got.h === h0 ? null : { run: sized };
  },
};

/**
 * Where a note put down in the diagram lands: over the lifeline whose
 * column the point is in, else beside the nearest lifeline on the side the
 * point is, at the place in time the point's height falls at. Null when
 * the diagram has no lifeline drawn.
 */
export function addNoteAt(
  ctx: KindContext,
  node: { readonly [field: string]: unknown },
  pointer: Pick<Pointer, 'at'> & Partial<Pointer>
): Landing | null {
  const at: Point = pointer.at;
  const start: KindStart = ctx;
  const over = lifelineAt(ctx.doc, ctx.boxes, at, pointer.px ?? 1);
  const spot: Spot | undefined =
    over !== undefined ? { lifeline: over, side: null } : spotAt(start, at.x);
  if (!spot) return null;
  if (ctx.locked(spot.lifeline))
    return { into: spot.lifeline, word: say(ctx, 'locked') };
  const place = placeAt(rows(start), at.y);
  const line = across(start, place.rule);
  return {
    run: run('addNote', {
      lifeline: spot.lifeline,
      ...(spot.side ? { side: spot.side } : {}),
      index: place.index,
      joins: joinsAt(start, place.index, at.y),
      ...(typeof node.label === 'string' && node.label
        ? { label: node.label }
        : {}),
    }),
    into: spot.lifeline,
    ...(line ? { line } : {}),
  };
}

/** The handles of a lifeline's parts: by the one bar selected, a square
 *  at each end, which drags that end from message to message; by the one
 *  note selected, the squares that size it; and by the one lifeline
 *  selected in a diagram with a message, a button that adds a bar to it. */
export function partHandles(ctx: KindContext, thing: KindThing): KindHandle[] {
  if (!thing.selected || ctx.selection.length !== 1) return [];
  const { box, id } = thing;
  const node = ctx.node(id);
  if (!node) return [];
  if (node.shape === 'lifeline') {
    const from = firstFree(ctx, id);
    if (from === undefined || ctx.locked(id)) return [];
    return [
      {
        name: 'addActivation',
        at: { x: middle(box), y: box.y + box.h },
        offset: { x: 20, y: 18 },
        glyph: 'plus',
        run: run('addActivation', { lifeline: id, from }),
      },
    ];
  }
  if (ctx.locked(id)) return [];
  if (isBar(ctx, id))
    return [
      {
        name: 'barTop',
        at: { x: middle(box), y: box.y },
        glyph: 'square',
        grip: 'barEnd',
      },
      {
        name: 'barBottom',
        at: { x: middle(box), y: box.y + box.h },
        glyph: 'square',
        grip: 'barEnd',
      },
    ];
  if (!isNote(ctx, id)) return [];
  return sizeHandles(node).map(name => ({
    name,
    label: 'noteSize',
    at: {
      x: name.includes('e')
        ? box.x + box.w
        : name.includes('w')
          ? box.x
          : middle(box),
      y: name.includes('s') ? box.y + box.h : box.y + box.h / 2,
    },
    glyph: 'square' as const,
    grip: 'noteSize',
  }));
}
