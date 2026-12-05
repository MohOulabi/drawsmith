/* The library's own sequence diagram, as a kind: the object a host could
   have written. How its lifelines and messages are moved by hand, the
   handles at a message's ends and at the end of a lifeline's tail, where
   a new lifeline lands, the order it is read in and its words are said
   here through what any kind says. Its commands are the built-in ones
   (`addMessage`, `moveMessage`, `moveLifeline`, `reconnect`, `resize`,
   `keepDrawnSpacing`), named by its moves. What stays the library's
   under the name `sequence`, and is not read from this object: how a
   sequence diagram is laid out and drawn, and how Mermaid and PlantUML
   are read into one and written from one. */

import type { Rect } from '../../geometry/types';
import { aroundPoints, type Placed, readingOrder } from '../../kind-kit/places';
import { type SequenceDrawn, sequenceSnap } from '../../model/sequence-snap';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Point,
} from '../../model/types';
import { defineKind, type Kind } from '../kind';
import type { KindHandle, KindThing } from '../look';
import type {
  KindContext,
  KindStart,
  Landing,
  LandingRun,
  Move,
  Pointer,
} from '../moves';
import {
  addFragmentAt,
  fragment,
  fragmentEdge,
  fragmentHandles,
  section,
} from './sequence-fragments';
import { SEQUENCE_PANEL, SEQUENCE_PANEL_WORDS } from './sequence-panel';
import {
  activation,
  activationEnd,
  addNoteAt,
  note,
  noteSize,
  partHandles,
} from './sequence-parts';
import {
  type LinePick,
  lifelinesOf,
  type MessageStart,
  messageStart,
  messagesOf,
  type NewMessageArgs,
  placeLifeline,
  placeMessages,
  placeNewMessage,
  type SeatPick,
  type SpacedStart,
  spacedStart,
  spacingRun,
  turnsFor,
} from './sequence-place';
import {
  across,
  isLifeline,
  isMessage,
  laidOutNow,
  lifelineAt,
  middle,
  placeAt,
  RULE_OUT,
  rows,
  say,
  stopWords,
  wordsOf,
} from './sequence-read';

/** The place among the lifelines at `start`, without `moved`, that a drop
 *  at `x` takes, and the x of the rule that marks it. */
function turnAt(
  start: KindStart,
  rtl: boolean,
  moved: Id | undefined,
  x: number
): { index: number; rule: number } | null {
  // A lifeline not drawn yet (one added since the picture was drawn) is
  // passed over: it keeps its turn and decides nothing.
  const others = lifelinesOf(start.doc)
    .filter(l => l.id !== moved)
    .map(l => start.boxes.get(l.id));
  // In `nodes` order the lifelines stand left to right, or right to left.
  const before = (m: number) => (rtl ? m > x : m < x);
  const past = others.findIndex(o => o !== undefined && !before(middle(o)));
  const index = past < 0 ? others.length : past;
  const a = others.slice(0, index).findLast(o => o !== undefined);
  const b = others.slice(index).find(o => o !== undefined);
  const near = (r: Rect, side: 1 | -1) =>
    side > 0 ? r.x + r.w + RULE_OUT : r.x - RULE_OUT;
  const toward: 1 | -1 = rtl ? -1 : 1;
  const rule =
    a && b
      ? (middle(a) + middle(b)) / 2
      : a
        ? near(a, toward)
        : b
          ? near(b, toward > 0 ? -1 : 1)
          : x;
  return { index, rule };
}

/** The rule down the diagram at `x`, the height of the headers. */
function down(
  start: KindStart,
  x: number
): { from: Point; to: Point } | undefined {
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const l of lifelinesOf(start.doc)) {
    const b = start.boxes.get(l.id);
    if (!b) continue;
    top = Math.min(top, b.y);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return Number.isFinite(top)
    ? { from: { x, y: top }, to: { x, y: bottom } }
    : undefined;
}

/** What is drawn on lifeline `id` at `start`, as `sequenceSnap` reads it:
 *  its header, the bars on it and the lines of its messages. */
function drawnOn(start: KindStart, id: Id): SequenceDrawn {
  const boxes: Record<Id, Rect> = {};
  const lines: Record<Id, readonly Point[]> = {};
  for (const n of start.doc.nodes) {
    if (n.id !== id && n.lifeline !== id) continue;
    const b = start.boxes.get(n.id);
    if (b) boxes[n.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
  }
  for (const e of start.doc.edges) {
    if (e.from !== id && e.to !== id) continue;
    const p = start.lines.get(e.id);
    if (p) lines[e.id] = p;
  }
  return { boxes, lines };
}

/** What a live move keeps for the length of its drag. */
interface Kept {
  live?: boolean;
  /** The lifelines in hand go as one block, as those of a frame do. */
  block?: boolean;
  spaced?: SpacedStart | null;
  lines?: MessageStart;
}

/** The lifelines as drawn at the press, read once a drag. */
function spacedOf(ctx: KindContext): SpacedStart | null {
  const kept = ctx.memo as Kept;
  if (kept.spaced === undefined)
    kept.spaced = spacedStart(ctx.start, ctx.direction === 'RL');
  return kept.spaced;
}

/** The messages as drawn at the press, read once a drag. */
function linesOf(ctx: KindContext): MessageStart {
  const kept = ctx.memo as Kept;
  kept.lines ??= messageStart(ctx.start);
  return kept.lines;
}

/** What turns a diagram that holds every place into one spaced by room,
 *  to run before the first frame of a live move. */
function spacing(ctx: KindContext, spaced: SpacedStart): LandingRun[] {
  const run = spacingRun(ctx, ctx.start, spaced);
  return run ? [run] : [];
}

/**
 * A message drawn from the lifeline `from`: to the lifeline whose column
 * the pointer is in, at the place in time where it is let go, between the
 * two messages whose lines are nearest above and below. A drag that
 * leaves the lifeline and comes back onto it adds a self message, on the
 * side the pointer was last on. Meanwhile a level line follows the
 * pointer from the lifeline's tail, the lifeline it would reach is
 * outlined, and a rule marks the place in time.
 */
function draw(ctx: KindContext, from: Id, pointer: Pointer): Landing | null {
  const home = ctx.start.boxes.get(from);
  if (!isLifeline(ctx, from) || !home) return null;
  const at = pointer.at;
  const kept = ctx.memo as { left?: boolean; side?: 'left' | 'right' };
  const over = lifelineAt(ctx.start.doc, ctx.start.boxes, at, pointer.px);
  if (over !== from) {
    kept.left = true;
    kept.side = at.x < middle(home) ? 'left' : 'right';
  }
  const preview = [{ x: middle(home), y: at.y }, at];
  if (over === undefined || (over === from && !kept.left)) return { preview };
  const place = placeAt(rows(ctx.start), at.y);
  const line = across(ctx.start, place.rule);
  const shown = { preview, into: over, ...(line ? { line } : {}) };
  if (ctx.locked(over)) return { ...shown, also: say(ctx, 'locked') };
  const args: NewMessageArgs = { from, to: over, index: place.index };
  if (from === over && kept.side === 'left') args.edge = { loopSide: 'left' };
  // At the pointer's height, where there is room for it there.
  const placed =
    ctx.region === null
      ? null
      : placeNewMessage(ctx, messageStart(ctx.start), args, at.y);
  return { ...shown, run: { command: 'addMessage', args: placed ?? args } };
}

/** A lifeline's tail is the grip a message is drawn from. */
const drawMessage: Move = {
  of: (el, ctx) => isLifeline(ctx, el.id),
  grip: 'stem',
  needs: ['connect'],
  cursor: 'connect',
  land: (ctx, ids, pointer) => draw(ctx, ids[0] as Id, pointer),
};

/**
 * One end of a message taken to another lifeline by the handle at that
 * end: onto the lifeline whose column the pointer is in. Let go anywhere
 * else, the end stays.
 */
function endMove(end: 'from' | 'to'): Move {
  return {
    of: (el, ctx) => isMessage(ctx, el.id),
    grip: end,
    needs: ['connect'],
    cursor: 'connect',
    land(ctx, ids, pointer) {
      const id = ids[0] as Id;
      const edge = ctx.edge(id);
      const stays =
        edge && ctx.start.boxes.get(end === 'to' ? edge.from : edge.to);
      if (!edge || !stays) return null;
      const y = ctx.start.lines.get(id)?.[0]?.y ?? pointer.at.y;
      const fixed = { x: middle(stays), y };
      const free = { x: pointer.at.x, y };
      const preview = end === 'from' ? [free, fixed] : [fixed, free];
      const over = lifelineAt(
        ctx.start.doc,
        ctx.start.boxes,
        pointer.at,
        pointer.px
      );
      if (over === undefined || over === edge[end]) return { preview };
      if (ctx.locked(over))
        return { preview, into: over, also: say(ctx, 'locked') };
      return {
        preview,
        into: over,
        run: { command: 'reconnect', args: { id, end, target: over } },
      };
    },
  };
}

/** What a key that moved a message's end says: the message's words, the
 *  lifeline's, and which end. */
function endWords(
  ctx: KindContext,
  edge: DiagramEdge,
  end: 'from' | 'to',
  target: DiagramNode
): string {
  const one = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  return say(ctx, end === 'to' ? 'goesTo' : 'comesFrom', {
    message: one(edge.label) || say(ctx, 'aMessage'),
    lifeline: one(target.label) || say(ctx, 'aLifeline'),
  });
}

/** Where the selected messages `ids` go when the first is let go at the
 *  height `y` and the diagram is not laid out at once: together to the
 *  place in time there among the messages that stay, in the order they
 *  stood in. */
function timesTogether(
  ctx: KindContext,
  ids: readonly Id[],
  y: number
): { rule: number; others: { id: Id; index: number }[] } {
  const moved = new Set(ids);
  const all = messagesOf(ctx.start.doc).map(m => m.id);
  const stay = all.filter(m => !moved.has(m));
  const lines: number[] = [];
  const drawn: Id[] = [];
  for (const m of stay) {
    const at = ctx.start.lines.get(m)?.[0]?.y;
    if (at === undefined) continue;
    lines.push(at);
    drawn.push(m);
  }
  const place = placeAt(lines, y);
  // Before the message that stays whose line is the first below.
  const next = drawn[place.index];
  const at = next === undefined ? stay.length : stay.indexOf(next);
  const order = [
    ...stay.slice(0, at),
    ...all.filter(m => moved.has(m)),
    ...stay.slice(at),
  ];
  const now = messagesOf(ctx.doc).map(m => m.id);
  return {
    rule: place.rule,
    others: turnsFor(now, order, moved, ids[0] as Id),
  };
}

/**
 * A message dragged by its line to another place in time. Where its
 * diagram is laid out at once it moves live: its line lands where the
 * pointer takes it, with the other selected messages, while every other
 * line stays where it is drawn, and at a fragment's edge it joins or
 * leaves the fragment. Near its automatic place it takes it and gives its
 * room back, and near another line it is held level with it. Elsewhere,
 * and for a copy, a rule marks the place in time and the drop gives it
 * that turn. Up and Down move the selected messages a place earlier or
 * later; Left and Right move one message's arrowhead's end to the next
 * lifeline that way, and with Shift the end it starts from.
 */
const message: Move = {
  of: (el, ctx) => isMessage(ctx, el.id),
  needs: ['move'],
  copies: true,
  // A message only goes up and down, so Shift does not hold it still.
  oneAxis: false,
  live(ctx, ids) {
    const kept = ctx.memo as Kept;
    kept.live =
      laidOutNow(ctx) &&
      spacedOf(ctx) !== null &&
      linesOf(ctx).lines.has(ids[0] as Id);
    return kept.live;
  },
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const spaced = spacedOf(ctx);
    if (!(ctx.memo as Kept).live || !spaced) {
      const several = ids.length > 1 && !pointer.copy;
      const place = several
        ? timesTogether(ctx, ids, pointer.at.y)
        : placeAt(rows(ctx.start, pointer.copy ? undefined : id), pointer.at.y);
      const drawn = ctx.start.lines.get(id);
      const a = drawn?.[0];
      const b = drawn?.at(-1);
      const line = across(ctx.start, place.rule);
      return {
        run: {
          command: 'moveMessage',
          args:
            'others' in place
              ? { id, others: place.others }
              : { id, index: place.index },
        },
        ...(line ? { line } : {}),
        ...(a && b
          ? {
              preview: [
                { x: a.x, y: pointer.at.y },
                { x: b.x, y: pointer.at.y },
              ],
            }
          : {}),
      };
    }
    const { pull, reach } = pointer;
    const pick: LinePick = (y, seat, others) => {
      if (!pull) return { y, seat: false, level: false };
      if (Math.abs(y - seat) <= reach)
        return { y: seat, seat: true, level: false };
      let best: number | null = null;
      for (const o of others)
        if (
          Math.abs(y - o) <= reach &&
          (best === null || Math.abs(y - o) < Math.abs(y - best))
        )
          best = o;
      return best === null
        ? { y, seat: false, level: false }
        : { y: best, seat: false, level: true };
    };
    const before = spacing(ctx, spaced);
    const placed = placeMessages(
      ctx,
      linesOf(ctx),
      { lead: id, ids, dy: pointer.by.y },
      pick,
      before
    );
    if (!placed) return null;
    const rule =
      placed.automatic || placed.level
        ? across(ctx.start, placed.y)
        : undefined;
    const fragment = (key: string, f: Id) => {
      const name = wordsOf(ctx.doc, f);
      return name ? say(ctx, key, { name }) : say(ctx, `${key}One`);
    };
    const said = [
      ...placed.joined.map(f => fragment('joined', f)),
      ...placed.left.map(f => fragment('left', f)),
    ];
    return {
      run: [...before, { command: 'moveMessage', args: placed.args }],
      ...(rule
        ? {
            guides: [
              { axis: 'y', at: placed.y, from: rule.from.x, to: rule.to.x },
            ],
          }
        : {}),
      ...(said.length > 0 ? { also: said.join(' ') } : {}),
    };
  },
  step(ctx, ids, way, far) {
    const id = ids[0] as Id;
    const edge = ctx.edge(id);
    if (!edge) return null;
    if (ids.length > 1) {
      // Several: each a place earlier or later, past the next message
      // that stays.
      if (way !== 'up' && way !== 'down') return null;
      const order = messagesOf(ctx.doc).map(m => m.id);
      const moved = new Set(ids.filter(k => order.includes(k)));
      const others = turnsFor(
        order,
        steppedOrder(order, moved, way === 'down' ? 1 : -1),
        moved,
        id
      );
      return { run: { command: 'moveMessage', args: { id, others } } };
    }
    if (way === 'up' || way === 'down') {
      const at = messagesOf(ctx.doc).findIndex(m => m.id === id);
      if (at < 0) return null;
      const index = Math.max(0, at + (way === 'down' ? 1 : -1));
      return { run: { command: 'moveMessage', args: { id, index } } };
    }
    const end = far ? 'from' : 'to';
    const lifelines = lifelinesOf(ctx.doc);
    const at = lifelines.findIndex(n => n.id === edge[end]);
    const turn = (way === 'right' ? 1 : -1) * (ctx.direction === 'RL' ? -1 : 1);
    const target = lifelines[at + turn];
    if (at < 0 || !target) return null;
    const run = {
      command: 'reconnect',
      args: { id, end, target: target.id },
    };
    const after = ctx.after(run);
    return {
      run,
      ...(after && after !== ctx.doc
        ? { word: endWords(ctx, edge, end, target) }
        : {}),
    };
  },
};

/** The order `ids` stand in once each of `moved` has gone one place
 *  along it, towards its end when `turn` is 1 and its start when -1: past
 *  the next thing that stays, where there is one. */
function steppedOrder(
  ids: readonly Id[],
  moved: ReadonlySet<Id>,
  turn: 1 | -1
): Id[] {
  const out = [...ids];
  const swap = (k: number) => {
    const a = out[k] as Id;
    const b = out[k + turn];
    if (b === undefined || !moved.has(a) || moved.has(b)) return;
    out[k] = b;
    out[k + turn] = a;
  };
  if (turn > 0) for (let k = out.length - 2; k >= 0; k--) swap(k);
  else for (let k = 1; k < out.length; k++) swap(k);
  return out;
}

/** Where the selected lifelines `ids` go when the first is let go at `x`
 *  and the diagram is not laid out at once: the first takes the turn
 *  there among the lifelines that stay, and the rest stand after it as
 *  they stood. */
function turnsTogether(
  ctx: KindContext,
  ids: readonly Id[],
  x: number
): { index: number; rule: number; others: { id: Id; index: number }[] } | null {
  const rtl = ctx.direction === 'RL';
  const moved = new Set(ids);
  const all = lifelinesOf(ctx.start.doc).map(l => l.id);
  const stay = all.filter(id => !moved.has(id));
  // The turn among the lifelines that stay, read as for one lifeline.
  const stays = stay.map(id => ctx.start.boxes.get(id));
  const before = (m: number) => (rtl ? m > x : m < x);
  const past = stays.findIndex(o => o !== undefined && !before(middle(o)));
  const at = past < 0 ? stay.length : past;
  const one = turnAt(ctx.start, rtl, ids[0], x);
  if (!one) return null;
  const order = [
    ...stay.slice(0, at),
    ...all.filter(id => moved.has(id)),
    ...stay.slice(at),
  ];
  const turns = turnsFor(
    lifelinesOf(ctx.doc).map(l => l.id),
    order,
    moved,
    ids[0] as Id
  );
  const first = turns[0];
  if (!first) return null;
  return { index: first.index, rule: one.rule, others: turns.slice(1) };
}

/**
 * A lifeline dragged by its header. Where its diagram is laid out at
 * once it moves live: across, its tail lands where the pointer takes it
 * and its turn among the lifelines follows where it passes their tails,
 * while every other lifeline stays where it is drawn; down, its header
 * drops below the top row, stopping above the first thing on its
 * lifeline. Near its automatic place it takes it and gives its room back,
 * and near the top row it goes back onto it. Elsewhere, and for a copy, a
 * rule marks its turn among the lifelines and the drop gives it that
 * turn. The other selected lifelines go with it, across and down by as
 * much, each to the turn its own tail lands at and no lower than the
 * first thing on it, and the lifelines between them stay where they are
 * drawn. Left and Right move the selected lifelines a place along the
 * lifelines as they are drawn.
 */
const lifeline: Move = {
  of: (el, ctx) => isLifeline(ctx, el.id),
  needs: ['move'],
  copies: true,
  live(ctx, ids) {
    const kept = ctx.memo as Kept;
    kept.live =
      laidOutNow(ctx) &&
      spacedOf(ctx) !== null &&
      ctx.start.boxes.has(ids[0] as Id);
    return kept.live;
  },
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const rtl = ctx.direction === 'RL';
    const spaced = spacedOf(ctx);
    const head = ctx.start.boxes.get(id);
    const rest = ids.slice(1).filter(k => k !== id && isLifeline(ctx, k));
    if (!(ctx.memo as Kept).live || !spaced || !head) {
      const together =
        rest.length > 0 && !pointer.copy
          ? turnsTogether(ctx, [id, ...rest], pointer.at.x)
          : null;
      const place =
        together ??
        turnAt(ctx.start, rtl, pointer.copy ? undefined : id, pointer.at.x);
      if (!place) return null;
      const line = down(ctx.start, place.rule);
      const others =
        together && together.others.length > 0
          ? { others: together.others }
          : {};
      return {
        run: {
          command: 'moveLifeline',
          args: { id, index: place.index, ...others },
        },
        ...(line ? { line } : {}),
      };
    }
    const { pull, reach } = pointer;
    const row = spaced.row;
    /** How far the header of `k` drops, and where it stops. */
    const dropOf = (k: Id) => {
      const was = ctx.start.doc.nodes.find(n => n.id === k)?.drop ?? 0;
      let drop = Math.max(0, was + pointer.by.y);
      if (pull && drop > 0 && drop <= reach) drop = 0;
      // Read against the drawing and the document as they stood at the
      // press.
      const snapped = sequenceSnap(
        ctx.start.doc,
        { kind: 'header', id: k, drop },
        drawnOn(ctx.start, k)
      );
      if (snapped.stop) drop = Math.max(0, snapped.drop);
      return { drop, stop: snapped.stop };
    };
    const { drop, stop } = dropOf(id);
    const pick: SeatPick = (x, seat) =>
      pull && seat !== null && Math.abs(x - seat) <= reach
        ? { x: seat, automatic: true }
        : { x, automatic: false };
    const before = spacing(ctx, spaced);
    const others = rest
      .filter(k => spaced.stems.has(k))
      .map(k => {
        const d = dropOf(k).drop;
        return { id: k, drop: d === 0 ? null : d };
      });
    const placed = placeLifeline(
      ctx,
      spaced,
      {
        id,
        x: middle(head) + pointer.by.x,
        drop: drop === 0 ? null : drop,
        ...(others.length > 0 ? { others } : {}),
        ...((ctx.memo as Kept).block ? { block: true } : {}),
      },
      pick,
      before
    );
    if (!placed) return null;
    const top = row + drop;
    const stems = [...spaced.stems.values()];
    const tops = [...spaced.tops.values()];
    const guides: NonNullable<Landing['guides']>[number][] = [];
    if (pull && placed.seat !== null && placed.x === placed.seat)
      guides.push({
        axis: 'x',
        at: placed.x,
        from: Math.min(...tops, top),
        to: Math.max(...tops, top) + head.h,
      });
    if (pull && drop === 0 && pointer.by.y !== 0)
      guides.push({
        axis: 'y',
        at: row,
        from: Math.min(...stems, placed.x) - head.w / 2,
        to: Math.max(...stems, placed.x) + head.w / 2,
      });
    const word = stop ? stopWords(ctx, stop.at) : undefined;
    return {
      run: [...before, { command: 'moveLifeline', args: placed.args }],
      guides,
      ...(stop && word !== undefined
        ? {
            stop: {
              at: { x: placed.x, y: stop.y },
              word,
              axis: 'y' as const,
            },
            word,
          }
        : {}),
    };
  },
  step(ctx, ids, way) {
    const id = ids[0] as Id;
    if (way === 'up' || way === 'down') return null;
    const order = lifelinesOf(ctx.doc).map(n => n.id);
    const at = order.indexOf(id);
    if (at < 0) return null;
    const turn = (way === 'right' ? 1 : -1) * (ctx.direction === 'RL' ? -1 : 1);
    if (ids.length === 1)
      return {
        run: {
          command: 'moveLifeline',
          args: { id, index: Math.max(0, at + turn) },
        },
      };
    // Several: each a place along, past the next lifeline that stays.
    const moved = new Set(ids.filter(k => order.includes(k)));
    const turns = turnsFor(
      order,
      steppedOrder(order, moved, turn > 0 ? 1 : -1),
      moved,
      id
    );
    const first = turns[0];
    if (!first) return null;
    return {
      run: {
        command: 'moveLifeline',
        args: { id, index: first.index, others: turns.slice(1) },
      },
    };
  },
};

/** The lifelines the frame `id` of the unit holds, directly or in a
 *  frame inside it, in `nodes` order. */
function framed(ctx: KindContext, id: Id): Id[] {
  const groups = ctx.doc.groups ?? [];
  if (id === ctx.region || !groups.some(g => g.id === id)) return [];
  const inside = (group: Id | undefined): boolean => {
    for (let g = group, n = 0; g !== undefined && n < 64; n++) {
      if (g === id) return true;
      g = groups.find(x => x.id === g)?.group;
    }
    return false;
  };
  return lifelinesOf(ctx.doc)
    .filter(l => inside(l.group))
    .map(l => l.id);
}

/** `landing` with the frame its lifelines are moved as named in the move
 *  it runs, so the step is named for the frame. */
function asFrame(landing: Landing | null, frame: Id): Landing | null {
  if (!landing || landing.run === undefined) return landing;
  const named = (one: string | LandingRun) =>
    typeof one !== 'string' && one.command === 'moveLifeline'
      ? { ...one, args: { ...(one.args as object), frame } }
      : one;
  const run = landing.run;
  return {
    ...landing,
    run:
      typeof run === 'string' || !Array.isArray(run)
        ? named(run as string | LandingRun)
        : (run as readonly (string | LandingRun)[]).map(named),
  };
}

/**
 * A frame round lifelines dragged by its title: its lifelines go along
 * the row together, as selected lifelines dragged by one of them do, and
 * stay on their own rows. A locked lifeline in it stays. Left and Right
 * move them a place along the lifelines.
 */
const frame: Move = {
  of: (el, ctx) => framed(ctx, el.id).length > 0,
  grip: 'frame-title',
  keys: 'move',
  needs: ['move'],
  live(ctx, ids) {
    const held = framed(ctx, ids[0] as Id).filter(k => !ctx.locked(k));
    return (
      held.length > 0 &&
      typeof lifeline.live === 'function' &&
      lifeline.live(ctx, held)
    );
  },
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const held = framed(ctx, id).filter(k => !ctx.locked(k));
    if (held.length === 0) return { also: say(ctx, 'locked') };
    (ctx.memo as Kept).block = true;
    const along = { ...pointer, by: { x: pointer.by.x, y: 0 } };
    return asFrame(lifeline.land(ctx, held, along), id);
  },
  step(ctx, ids, way, far, by) {
    const id = ids[0] as Id;
    const held = framed(ctx, id).filter(k => !ctx.locked(k));
    if (ids.length !== 1 || held.length === 0) return null;
    return asFrame(lifeline.step?.(ctx, held, way, far, by) ?? null, id);
  },
};

/**
 * A fragment, as `fragment` moves it, but with messages selected beside
 * it: a drag by the fragment then moves those messages, as a drag by one
 * of them does, and the fragment goes with the messages it holds.
 */
const fragmentOrMessages: Move = {
  ...fragment,
  live(ctx, ids) {
    const lines = together(ctx, ids[0] as Id);
    const live = lines ? message.live : fragment.live;
    return typeof live === 'function' ? live(ctx, lines ?? ids) : live === true;
  },
  land(ctx, ids, pointer) {
    const lines = together(ctx, ids[0] as Id);
    return lines
      ? message.land(ctx, lines, pointer)
      : fragment.land(ctx, ids, pointer);
  },
};

/** The selected messages a drag by the fragment `id` moves, the first of
 *  those it holds leading, when any is selected with it. */
function together(ctx: KindContext, id: Id): Id[] | null {
  const kept = ctx.memo as { together?: Id[] | null };
  if (kept.together !== undefined) return kept.together;
  let out: Id[] | null = null;
  if (ctx.selection.includes(id)) {
    const order = messagesOf(ctx.start.doc).map(m => m.id);
    const chosen = order.filter(
      m => ctx.selection.includes(m) && !ctx.locked(m)
    );
    const range = ctx.start.doc.nodes.find(n => n.id === id)?.messageRange;
    const all = ctx.start.doc.edges
      .filter(e => e.variant === 'message')
      .map(e => e.id);
    const held = new Set(range ? all.slice(range.from, range.to + 1) : []);
    const lead = chosen.find(m => held.has(m)) ?? chosen[0];
    if (lead !== undefined) out = [lead, ...chosen.filter(m => m !== lead)];
  }
  kept.together = out;
  return out;
}

/**
 * A lifeline's tail dragged longer or shorter by the handle at its end,
 * live. It stops at the last thing on its lifeline, where a bar across it
 * and the words say why; above that the words give its length. Where the
 * grid is kept to, the tail's end takes the nearest grid line. The chord
 * that grows a node makes the tail longer with Down and shorter with Up,
 * and the header wider with Right and narrower with Left.
 */
const tail: Move = {
  of: (el, ctx) => isLifeline(ctx, el.id),
  grip: 'tail',
  needs: ['resize'],
  live: true,
  keys: 'resize',
  cursor: 'ns-resize',
  oneAxis: false,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const head = ctx.start.boxes.get(id);
    if (!head) return null;
    const was = head.stem ?? 0;
    const top = head.y + head.h;
    let length = was + pointer.by.y;
    if (pointer.grid !== undefined && pointer.grid > 0)
      length = Math.round((top + length) / pointer.grid) * pointer.grid - top;
    const snapped = sequenceSnap(
      ctx.start.doc,
      { kind: 'tail', id, length },
      drawnOn(ctx.start, id)
    );
    // A tail that has not changed yet writes nothing.
    const kept = ctx.memo as { moved?: boolean };
    if (snapped.length !== was) kept.moved = true;
    const x = middle(head);
    // A locked tail keeps its length, and the words give that.
    if (ctx.locked(id))
      return {
        run: { command: 'resize', args: { id, stem: snapped.length } },
        word: say(ctx, 'tailLength', { length: ctx.number(was) }),
      };
    const word = snapped.stop
      ? stopWords(ctx, snapped.stop.at)
      : say(ctx, 'tailLength', { length: ctx.number(snapped.length) });
    return {
      ...(kept.moved
        ? { run: { command: 'resize', args: { id, stem: snapped.length } } }
        : {}),
      ...(snapped.stop
        ? {
            stop: {
              at: { x, y: snapped.stop.y },
              word,
              axis: 'y' as const,
            },
          }
        : {}),
      word,
    };
  },
  step(ctx, ids, way, _far, by) {
    const id = ids[0] as Id;
    const node = ctx.node(id);
    const head = ctx.boxes.get(id);
    if (ids.length !== 1 || !node || !head) return null;
    // The document's own numbers first: a run of presses is faster than
    // the drawing.
    if (way === 'up' || way === 'down') {
      const was = node.stem ?? head.stem ?? 0;
      const { length } = sequenceSnap(
        ctx.doc,
        { kind: 'tail', id, length: was + (way === 'down' ? by : -by) },
        drawnOn(ctx, id)
      );
      return length === was
        ? null
        : { run: { command: 'resize', args: { id, stem: length } } };
    }
    const w0 = node.w ?? head.w;
    const h0 = node.h ?? head.h;
    const asked = w0 + (way === 'right' ? by : -by);
    const low = ctx.least(node, asked);
    const w = Math.max(Math.ceil(low.w), asked);
    if (w === w0) return null;
    const box = {
      x: head.x,
      y: head.y,
      w,
      h: Math.max(h0, Math.ceil(low.h)),
    };
    return { run: { command: 'resize', args: { id, box } } };
  },
};

/** A node put down in a sequence diagram becomes a lifeline, at the turn
 *  among the lifelines the point falls in: before the first lifeline
 *  drawn past it in reading order, else after the last. A node with
 *  nothing said of it in a diagram that holds nothing, as a typed
 *  character gives, adds nothing: a first lifeline is put down. */
function add(
  ctx: KindContext,
  node: { readonly [field: string]: unknown },
  pointer: { readonly at: Point }
): Landing | null {
  if (ctx.nodes.length === 0 && Object.keys(node).length === 0) return null;
  if (node.shape === 'note') return addNoteAt(ctx, node, pointer);
  if (node.shape === 'fragment') return addFragmentAt(ctx, node, pointer);
  const rtl = ctx.direction === 'RL';
  const lifelines = lifelinesOf(ctx.doc);
  const past = lifelines.findIndex(n => {
    const b = ctx.boxes.get(n.id);
    if (!b) return false;
    return rtl ? middle(b) < pointer.at.x : middle(b) > pointer.at.x;
  });
  return {
    run: {
      command: 'addNode',
      args: {
        node: {
          ...node,
          ...(ctx.region !== null ? { group: ctx.region } : {}),
          shape: 'lifeline',
        },
        index: past < 0 ? lifelines.length : past,
      },
    },
  };
}

/**
 * The lifelines first, as they stand, then everything else in rows from
 * the top: each message, bar, note and fragment where it is drawn. With
 * nothing drawn to read, the lifelines, then the messages in time order,
 * then the rest.
 */
function order(
  doc: DiagramDoc,
  drawn?: {
    readonly boxes: ReadonlyMap<Id, Rect>;
    readonly lines: ReadonlyMap<Id, readonly Point[]>;
  }
): Id[] {
  const heads = new Set(lifelinesOf(doc).map(n => n.id));
  if (!drawn) {
    const lines = messagesOf(doc).map(m => m.id);
    const said = new Set<Id>([...heads, ...lines]);
    return [
      ...heads,
      ...lines,
      ...doc.nodes.filter(n => !said.has(n.id)).map(n => n.id),
      ...doc.edges.filter(e => !said.has(e.id)).map(e => e.id),
    ];
  }
  const rtl = doc.direction === 'RL';
  const first: Placed[] = [];
  const rest: Placed[] = [];
  for (const [id, b] of drawn.boxes) {
    if (heads.has(id)) first.push({ id, x: b.x, w: b.w, y: 0, h: 0 });
    else rest.push({ id, x: b.x, y: b.y, w: b.w, h: b.h });
  }
  for (const [id, points] of drawn.lines) rest.push(aroundPoints(id, points));
  return [...readingOrder(first, rtl), ...readingOrder(rest, rtl)];
}

/**
 * By the one node selected, when it is a lifeline, a square at the end of
 * its tail, which drags the tail longer or shorter. By the one thing
 * selected, when it is a message nothing locks, a handle at each end,
 * which takes that end to another lifeline.
 */
function handles(ctx: KindContext, thing: KindThing): KindHandle[] {
  if (!thing.selected) return [];
  if (isLifeline(ctx, thing.id)) {
    if (ctx.selection.filter(id => ctx.node(id)).length !== 1) return [];
    const { box } = thing;
    const stem = ctx.boxes.get(thing.id)?.stem ?? 0;
    return [
      {
        name: 'tail',
        at: { x: middle(box), y: box.y + box.h + stem },
        glyph: 'square',
        grip: 'tail',
      },
      ...partHandles(ctx, thing),
    ];
  }
  if (ctx.node(thing.id))
    return [...partHandles(ctx, thing), ...fragmentHandles(ctx, thing)];
  const wrap = fragmentHandles(ctx, thing);
  const points = thing.points;
  if (
    ctx.selection.length !== 1 ||
    !isMessage(ctx, thing.id) ||
    ctx.locked(thing.id) ||
    !points ||
    points.length < 2
  )
    return wrap;
  return [
    { name: 'to', at: points.at(-1) as Point, glyph: 'end', grip: 'to' },
    { name: 'from', at: points[0] as Point, glyph: 'end', grip: 'from' },
    ...wrap,
  ];
}

/**
 * The library's sequence diagram as a kind. An editor edits sequence
 * diagrams by it unless the host gives a kind of the same name,
 * `sequence`, in `kinds`: start one from this (`defineKind({ extends:
 * sequence, name: 'sequence', ... })`) to change a move, a handle, a
 * word, where a new lifeline lands or the order it is read in, to take
 * one out with `null`, and to keep the rest. How a sequence diagram is
 * laid out and drawn, and how Mermaid and PlantUML are read into one and
 * written from one, stay the library's under that name and are not read
 * from this object, so a saved sequence diagram draws the same with no
 * kind given.
 */
export const sequence: Kind = defineKind({
  name: 'sequence',
  label: 'Sequence diagram',
  words: {
    locked: 'Locked, so the sequence diagram did not change.',
    tail: 'Tail',
    from: 'Start of the message',
    to: 'End of the message',
    tailLength: 'Tail {length}',
    stopsAt: 'Stops at {name}',
    stopsHere: 'Stops here',
    joined: 'It joined {name}.',
    joinedOne: 'It joined a fragment.',
    left: 'It left {name}.',
    leftOne: 'It left a fragment.',
    goesTo: '{message} now goes to {lifeline}',
    comesFrom: '{message} now comes from {lifeline}',
    aMessage: 'The message',
    aLifeline: 'another lifeline',
    addActivation: 'Add an activation',
    barTop: 'Start of the activation',
    barBottom: 'End of the activation',
    noteSize: 'Size of the note',
    messageN: 'message {n}',
    barCovers: 'It now covers {from} to {to}.',
    barCoversOne: 'It now covers {name}.',
    noteBefore: 'It is now before {name}.',
    noteLast: 'It is now after the last message.',
    wrap: 'Wrap in a fragment',
    fragmentTop: 'Top edge of the fragment',
    fragmentBottom: 'Bottom edge of the fragment',
    sectionLine: 'Section line',
    aFragment: 'The fragment',
    holds: '{name} now holds {n} messages.',
    holdsOne: '{name} now holds one message.',
    keepsOne: '{name} keeps one message',
    sectionAt: 'The section now starts at {name}.',
    sectionEmpty: 'The section is now empty, after the last message.',
    needsMessages: 'A fragment goes round messages.',
    noteOver: 'It is now over {name}.',
    noteLeft: 'It is now to the left of {name}.',
    noteRight: 'It is now to the right of {name}.',
    // The words of the context menu's rows.
    spaceEvenly: 'Space lifelines evenly',
    alignTops: 'Align lifeline tops',
    tidyParts: 'Tidy up the selection',
    tidyAll: 'Tidy up the diagram',
    // The words of the inspector's rows.
    ...SEQUENCE_PANEL_WORDS,
  },
  // The context menu's rows: selecting a message and what follows it in
  // time, the selected lifelines spaced evenly and their headers put on
  // one row, then the spacing a person gave tidied, for what is selected
  // and for the whole diagram.
  menu: [
    { action: 'selectFollowing' },
    { command: 'distribute', args: { axis: 'h' }, label: 'spaceEvenly' },
    { command: 'align', args: { edge: 'top' }, label: 'alignTops' },
    { command: 'tidySelection', label: 'tidyParts' },
    { command: 'tidy', label: 'tidyAll' },
  ],
  // The inspector's rows for a lifeline and a message.
  panel: SEQUENCE_PANEL,
  editing: {
    byPosition: false,
    bends: false,
    ends: true,
    moves: {
      draw: drawMessage,
      endTo: endMove('to'),
      endFrom: endMove('from'),
      tail,
      message,
      lifeline,
      frame,
      activation,
      activationEnd,
      note,
      noteSize,
      fragment: fragmentOrMessages,
      fragmentEdge,
      section,
    },
    add,
    connect: draw,
    // Messages are drawn from lifelines only: a bar, a note or a fragment
    // starts no line.
    connectsFrom: isLifeline,
    order,
  },
  handles,
});
