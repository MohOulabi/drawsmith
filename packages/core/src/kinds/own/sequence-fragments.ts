/* The fragments of a sequence diagram (`loop`, `alt`, `opt` and the rest)
   edited by hand through the sequence kind: a fragment drawn round the
   messages selected or round the message it is put down on, its top and
   bottom edges dragged past messages to take them in or let them go, the
   rule of each section dragged between its messages, and the fragment
   itself slid over other messages. Its box stays the layout's, fitted
   round what it holds: a landing here names messages, and the built-in
   commands (`addFragment`, `setFragmentRange`, `moveFragment`,
   `moveSection`) write them. */

import type { DiagramDoc, DiagramNode, Id } from '../../model/types';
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
import {
  counted,
  drawnRows,
  liveNow,
  nearestRow,
  type Row,
} from './sequence-parts';
import { messagesOf } from './sequence-place';
import { isMessage, middle, say, wordsOf } from './sequence-read';

function run(command: string, args: unknown): LandingRun {
  return { command, args };
}

/** Whether `id` is a fragment of the unit round some of its messages. */
export function isFragment(ctx: KindContext, id: Id): boolean {
  const n = ctx.node(id);
  return n?.shape === 'fragment' && n.messageRange !== undefined;
}

/** A fragment's messages as turns among those of its diagram: its first,
 *  its last, and where each later section starts (one past the last for
 *  an empty last section). */
interface Held {
  from: number;
  to: number;
  sections: number[];
}

function heldBy(doc: DiagramDoc, node: DiagramNode | undefined): Held | null {
  const r = node?.messageRange;
  if (!node || !r) return null;
  const all = counted(doc);
  const turns = messagesOf(doc);
  const turnOf = (k: number) => {
    const at = turns.findIndex(m => m.id === all[k]?.id);
    return at < 0 ? turns.length : at;
  };
  const from = turnOf(r.from);
  const to = turnOf(r.to);
  if (from >= turns.length || to >= turns.length) return null;
  return { from, to, sections: (node.branches ?? []).map(b => turnOf(b.at)) };
}

/** The fragment's name as it is said: its words, else that it is one. */
function nameOf(ctx: KindContext, doc: DiagramDoc, id: Id): string {
  return wordsOf(doc, id) || say(ctx, 'aFragment');
}

/** What is said of how many messages fragment `id` now holds. */
function holdsWords(
  ctx: KindContext,
  doc: DiagramDoc,
  id: Id,
  count: number
): string {
  return say(ctx, count === 1 ? 'holdsOne' : 'holds', {
    name: nameOf(ctx, doc, id),
    n: ctx.number(count),
  });
}

/** The words of the message at turn `t` of `doc`, or which it is. */
function messageAt(ctx: KindContext, doc: DiagramDoc, t: number): string {
  const m = messagesOf(doc)[t];
  return (
    (m && wordsOf(doc, m.id)) || say(ctx, 'messageN', { n: ctx.number(t + 1) })
  );
}

/** What is said of the messages a fragment now runs over. */
function spanWords(
  ctx: KindContext,
  doc: DiagramDoc,
  from: number,
  to: number
): string {
  return from === to
    ? say(ctx, 'barCoversOne', { name: messageAt(ctx, doc, from) })
    : say(ctx, 'barCovers', {
        from: messageAt(ctx, doc, from),
        to: messageAt(ctx, doc, to),
      });
}

/** The row drawn for the message at turn `t`. */
function rowAt(list: readonly Row[], t: number): Row | undefined {
  return list.find(r => r.turn === t);
}

/**
 * A fragment dragged by its border, its tab or its words: it slides over
 * the messages of its diagram, message by message, holding as many as it
 * held, and the messages stay where they are. Up and Down slide it one
 * message, and with Shift its bottom edge alone takes a message in or
 * lets one go.
 */
export const fragment: Move = {
  of: (el, ctx) => isFragment(ctx, el.id),
  needs: ['move'],
  live: liveNow,
  oneAxis: false,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const doc = ctx.start.doc;
    const list = drawnRows(ctx.start);
    const was = heldBy(
      doc,
      doc.nodes.find(n => n.id === id)
    );
    const top = was && rowAt(list, was.from);
    const near = top && nearestRow(list, top.y + pointer.by.y);
    if (!was || !near) return null;
    const last = messagesOf(doc).length - 1;
    const from = Math.min(near.turn, last - (was.to - was.from));
    const first = messagesOf(doc)[from];
    if (!first) return null;
    return {
      run: run('moveFragment', { id, from: first.id }),
      ...(from !== was.from
        ? { also: spanWords(ctx, doc, from, from + was.to - was.from) }
        : {}),
    };
  },
  step(ctx, ids, way, far) {
    const id = ids[0] as Id;
    if (ids.length !== 1 || way === 'left' || way === 'right') return null;
    if (far) return edgeStep(ctx, id, way, 'to');
    const was = heldBy(ctx.doc, ctx.node(id));
    const turns = messagesOf(ctx.doc);
    const d = way === 'down' ? 1 : -1;
    const first = was && turns[was.from + d];
    if (!was || !first || !turns[was.to + d]) return null;
    return {
      run: run('moveFragment', { id, from: first.id }),
      word: spanWords(ctx, ctx.doc, was.from + d, was.to + d),
    };
  },
};

/** One press of Up or Down for an edge of fragment `id`: its first or
 *  last message one earlier or later. Null where there is none, or the
 *  edge would pass the other. */
function edgeStep(
  ctx: KindContext,
  id: Id,
  way: Way,
  end: 'from' | 'to'
): Landing | null {
  const was = heldBy(ctx.doc, ctx.node(id));
  if (!was || (way !== 'up' && way !== 'down')) return null;
  const at = was[end] + (way === 'down' ? 1 : -1);
  const to = messagesOf(ctx.doc)[at];
  if (!to || (end === 'from' ? at > was.to : at < was.from)) return null;
  const count = end === 'from' ? was.to - at + 1 : at - was.from + 1;
  return {
    run: run('setFragmentRange', { id, [end]: to.id }),
    word: holdsWords(ctx, ctx.doc, id, count),
  };
}

/**
 * The top or bottom edge of a fragment dragged by the square on it: the
 * edge passes each message as the pointer does, taking it in or letting
 * it go, the message now at the edge outlined, and stops at the
 * fragment's other edge, which keeps one message. The chord that grows a
 * node moves the bottom edge a message with Down and Up.
 */
export const fragmentEdge: Move = {
  of: (el, ctx) => isFragment(ctx, el.id),
  grip: 'fragmentEdge',
  needs: ['resize'],
  live: liveNow,
  cursor: 'ns-resize',
  oneAxis: false,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const doc = ctx.start.doc;
    const list = drawnRows(ctx.start);
    const was = heldBy(
      doc,
      doc.nodes.find(n => n.id === id)
    );
    if (!was || list.length === 0) return null;
    const top = ctx.handle === 'fragmentTop';
    const y = pointer.at.y;
    // The top edge holds every message whose line is below it, the bottom
    // edge every one above it.
    const inside = top
      ? list.find(r => r.y >= y)
      : list.findLast(r => r.y <= y);
    const other = rowAt(list, top ? was.to : was.from);
    if (!other) return null;
    const past =
      !inside || (top ? inside.turn > was.to : inside.turn < was.from);
    const at = past ? other : inside;
    const count = top ? was.to - at.turn + 1 : at.turn - was.from + 1;
    const box = ctx.start.boxes.get(id);
    const word = past
      ? say(ctx, 'keepsOne', { name: nameOf(ctx, doc, id) })
      : undefined;
    return {
      run: run('setFragmentRange', { id, [top ? 'from' : 'to']: at.id }),
      into: at.id,
      ...(at.turn !== (top ? was.from : was.to)
        ? { also: holdsWords(ctx, doc, id, count) }
        : {}),
      ...(word !== undefined && box
        ? {
            stop: {
              at: { x: middle(box), y: other.y },
              word,
              axis: 'y' as const,
            },
          }
        : {}),
    };
  },
  step(ctx, ids, way) {
    if (ids.length !== 1) return null;
    return edgeStep(
      ctx,
      ids[0] as Id,
      way,
      ctx.handle === 'fragmentTop' ? 'from' : 'to'
    );
  },
};

/** Which section a handle named `section:<k>` is for. */
function sectionOf(handle: string | undefined): number {
  const k = Number((handle ?? '').replace(/^section:/, ''));
  return Number.isInteger(k) && k >= 0 ? k : 0;
}

/** The turns a section's start may take: after the section before it (or
 *  the fragment's first message), and before the one after it (or one
 *  past the fragment's last message). */
function sectionRoom(was: Held, k: number): { low: number; high: number } {
  const before = was.sections[k - 1];
  const after = was.sections[k + 1];
  return {
    low: (before ?? was.from) + 1,
    high: after !== undefined ? after - 1 : was.to + 1,
  };
}

/** The words of section `k` of `node`, or of the fragment when `k` is
 *  before its first section. */
function sectionName(
  ctx: KindContext,
  doc: DiagramDoc,
  node: DiagramNode,
  k: number
): string {
  const label = node.branches?.[k]?.label;
  return (label ?? '').replace(/\s+/g, ' ').trim() || nameOf(ctx, doc, node.id);
}

/** The landing that starts section `k` of `node` at turn `turn`, kept to
 *  the room it has, with the stop it met. */
function sectionLanding(
  doc: DiagramDoc,
  node: DiagramNode,
  was: Held,
  k: number,
  turn: number
): { landing: Landing; stopped: 'low' | 'high' | null; turn: number } | null {
  const room = sectionRoom(was, k);
  if (room.low > room.high) return null;
  const at = Math.max(room.low, Math.min(room.high, turn));
  const message = messagesOf(doc)[at];
  const args = { id: node.id, index: k, at: message?.id ?? null };
  return {
    landing: { run: run('moveSection', args) },
    stopped: turn < room.low ? 'low' : turn > room.high ? 'high' : null,
    turn: at,
  };
}

/** What is said of where a section now starts. */
function sectionWords(
  ctx: KindContext,
  doc: DiagramDoc,
  was: Held,
  turn: number
): string {
  return turn <= was.to
    ? say(ctx, 'sectionAt', { name: messageAt(ctx, doc, turn) })
    : say(ctx, 'sectionEmpty');
}

/**
 * The rule of a fragment's section dragged by the grip on it: it steps
 * between the messages the fragment holds, and stops short of the section
 * before it and the one after it, each of which keeps a message, with a
 * bar and the words `Stops at else` where it stops. Up and Down move the
 * rule the keys are on one message.
 */
export const section: Move = {
  of: (el, ctx) => isFragment(ctx, el.id),
  grip: 'section',
  needs: ['move'],
  live: liveNow,
  cursor: 'ns-resize',
  oneAxis: false,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const doc = ctx.start.doc;
    const node = doc.nodes.find(n => n.id === id);
    const was = heldBy(doc, node);
    const k = sectionOf(ctx.handle);
    const list = drawnRows(ctx.start);
    if (!node || !was || was.sections[k] === undefined) return null;
    // The rule goes above the first message whose line is below it.
    const below = list.find(r => r.y > pointer.at.y);
    const turn = below ? below.turn : messagesOf(doc).length;
    const got = sectionLanding(doc, node, was, k, turn);
    if (!got) return null;
    const box = ctx.start.boxes.get(id);
    const beside =
      got.stopped === 'low' ? k - 1 : got.stopped === 'high' ? k + 1 : null;
    const edge =
      got.stopped === 'low'
        ? rowAt(list, got.turn - 1)
        : got.stopped === 'high'
          ? rowAt(list, Math.min(got.turn, list.length - 1))
          : undefined;
    const word =
      beside === null
        ? undefined
        : say(ctx, 'stopsAt', {
            name:
              beside >= 0 && beside < was.sections.length
                ? sectionName(ctx, doc, node, beside)
                : nameOf(ctx, doc, id),
          });
    return {
      ...got.landing,
      ...(got.turn !== was.sections[k]
        ? { also: sectionWords(ctx, doc, was, got.turn) }
        : {}),
      ...(word !== undefined && box && edge
        ? {
            stop: {
              at: { x: middle(box), y: edge.y },
              word,
              axis: 'y' as const,
            },
          }
        : {}),
    };
  },
  step(ctx, ids, way) {
    const id = ids[0] as Id;
    const node = ctx.node(id);
    const was = heldBy(ctx.doc, node);
    const k = sectionOf(ctx.handle);
    const at = was?.sections[k];
    if (ids.length !== 1 || !node || !was || at === undefined) return null;
    if (way !== 'up' && way !== 'down') return null;
    const got = sectionLanding(
      ctx.doc,
      node,
      was,
      k,
      at + (way === 'down' ? 1 : -1)
    );
    if (!got || got.turn === at) return null;
    return { ...got.landing, word: sectionWords(ctx, ctx.doc, was, got.turn) };
  },
};

/**
 * Where a fragment put down in the diagram lands: round the message whose
 * line is nearest the point, which is outlined. In a diagram with no
 * message drawn nothing is added, and the words say why.
 */
export function addFragmentAt(
  ctx: KindContext,
  node: { readonly [field: string]: unknown },
  pointer: Pick<Pointer, 'at'>
): Landing {
  const start: KindStart = ctx;
  const near = nearestRow(drawnRows(start), pointer.at.y);
  if (!near) return { word: say(ctx, 'needsMessages') };
  return {
    run: run('addFragment', {
      ids: [near.id],
      ...(typeof node.label === 'string' && node.label
        ? { label: node.label }
        : {}),
    }),
    into: near.id,
  };
}

/** Where the rule of each section of `node` is drawn: as the drawing
 *  says, else halfway between the lines of the messages either side. */
function ruleHeights(
  ctx: KindContext,
  node: DiagramNode,
  box: { y: number; h: number }
): number[] {
  const given = ctx.boxes.get(node.id)?.sections;
  const was = heldBy(ctx.doc, node);
  if (!was) return [];
  const list = drawnRows(ctx);
  return was.sections.map((t, k) => {
    const y = given?.[k];
    if (y !== undefined) return y;
    const above = rowAt(list, t - 1)?.y ?? box.y;
    const below = rowAt(list, t)?.y ?? box.y + box.h;
    return (above + below) / 2;
  });
}

/**
 * The handles of fragments: by the one fragment selected, a square on its
 * top edge and one on its bottom edge, which take messages in and let
 * them go, and a grip on the rule of each section; and by the first of
 * the messages selected, a button that draws a fragment round them all.
 */
export function fragmentHandles(
  ctx: KindContext,
  thing: KindThing
): KindHandle[] {
  if (!thing.selected) return [];
  const { box, id } = thing;
  if (isMessage(ctx, id)) {
    const picked = ctx.selection.filter(k => isMessage(ctx, k));
    const points = thing.points;
    if (picked[0] !== id || !points || points.length < 2) return [];
    if (picked.length !== ctx.selection.length) return [];
    const left = points.reduce((a, p) => (p.x < a.x ? p : a));
    return [
      {
        name: 'wrap',
        at: { x: left.x, y: left.y },
        offset: { x: -22, y: 0 },
        glyph: 'plus',
        run: run('addFragment', { ids: picked }),
      },
    ];
  }
  const node = ctx.node(id);
  if (!node || !isFragment(ctx, id)) return [];
  if (ctx.selection.length !== 1 || ctx.locked(id)) return [];
  const x = middle(box);
  return [
    {
      name: 'fragmentTop',
      at: { x, y: box.y },
      glyph: 'square',
      grip: 'fragmentEdge',
    },
    {
      name: 'fragmentBottom',
      at: { x, y: box.y + box.h },
      glyph: 'square',
      grip: 'fragmentEdge',
    },
    ...ruleHeights(ctx, node, box).map(
      (y, k): KindHandle => ({
        name: `section:${k}`,
        label: 'sectionLine',
        at: { x: box.x, y },
        glyph: 'grip',
        grip: 'section',
      })
    ),
  ];
}
