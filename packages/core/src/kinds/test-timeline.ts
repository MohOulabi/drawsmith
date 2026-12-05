/* A kind as a host would write one: a timeline, its events along a line
   in the order the document holds them. The layout sets every place, so
   nothing in it is placed by hand and no line is bent. */

import { deleteElements } from '../commands/elements';
import { targets } from '../commands/model';
import type { Rect } from '../geometry/types';
import { between, type Gap } from '../kind-kit/between';
import { slide } from '../kind-kit/slide';
import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import type { NodeContent, Op } from '../ops/types';
import type { LayoutResult } from '../parts/layouts';
import type { KindCommand, KindCommands } from './commands';
import {
  defineKind,
  type Kind,
  type KindRead,
  type KindReadOptions,
  type KindUnit,
} from './kind';
import type { KindHandle, KindLook, KindThing } from './look';
import type { AddedNode, KindContext } from './moves';

/** How far apart two events stand, from left edge to left edge. */
export const EVENT_GAP = 200;

/* What follows is the timeline as it is edited. A node whose `meta.about`
   names an event is a note on it, which means nothing without its
   event. */

/** Arguments of the timeline's `addAfter`. */
export interface AddAfterArgs {
  /** The new event's words. Absent: `Event`. */
  label?: string;
}

/** Adds an event after the selected one, in its place in the document's
 *  order and joined into the chain of lines, and selects it. */
const addAfter: KindCommand<AddAfterArgs> = {
  needs: ['connect'],
  run(ctx, args) {
    const { unit } = ctx;
    const at = unit.selection.find(id => unit.node(id));
    if (at === undefined) return { ops: [] };
    const id = unit.newId('node');
    const next = unit.edges.find(e => e.from === at);
    const ops: Op[] = [
      {
        op: 'add',
        node: {
          id,
          label: args?.label ?? 'Event',
          w: 120,
          h: 40,
          ...(unit.region === null ? {} : { group: unit.region }),
        },
        at: ctx.doc.nodes.findIndex(n => n.id === at) + 1,
      },
      { op: 'add', edge: { id: unit.newId('edge'), from: at, to: id } },
    ];
    if (next) ops.push({ op: 'update', id: next.id, set: { from: id } });
    return { ops, select: [id] };
  },
};

/** Arguments of the timeline's `setMilestone`, as its panel field gives
 *  them. */
export interface SetMilestoneArgs {
  value: boolean;
}

/** Makes the selected events milestones, drawn as diamonds, or plain
 *  events again. */
const setMilestone: KindCommand<SetMilestoneArgs> = {
  run(ctx, args) {
    const { unit } = ctx;
    const shape = args?.value ? 'diamond' : 'round';
    const ops: Op[] = unit.selection.flatMap(id => {
      const node = unit.node(id);
      return node && !node.meta?.about && node.shape !== shape
        ? [{ op: 'update' as const, id, set: { shape } }]
        : [];
    });
    return { ops };
  },
};

/** The timeline's own delete: the built-in one, and then the events
 *  either side of those deleted are joined, so the chain stays whole. */
const deleteEvents: NonNullable<KindCommands['deleteElements']> = {
  run(ctx, args) {
    const { unit } = ctx;
    const out = deleteElements(ctx, args);
    const going = new Set(
      out.ops.flatMap(op => (op.op === 'remove' ? [op.id] : []))
    );
    if (!targets(ctx, args?.ids).some(id => going.has(id))) return out;
    const next = new Map<Id, Id>();
    for (const e of unit.edges)
      if (!unit.node(e.from)?.meta?.about) next.set(e.from, e.to);
    const ops: Op[] = [...out.ops];
    for (const n of unit.nodes) {
      if (going.has(n.id)) continue;
      let to = next.get(n.id);
      if (to === undefined || !going.has(to)) continue;
      while (to !== undefined && going.has(to)) to = next.get(to);
      if (to !== undefined)
        ops.push({
          op: 'add',
          edge: { id: unit.newId('edge'), from: n.id, to },
        });
    }
    return { ...out, ops };
  },
};

/** How far a milestone may be slid off its place, each way: half way to
 *  the event beside it, less room for the two of them. */
export const MILESTONE_REACH = 40;

/** The unit's events in order, without its notes. */
function eventsOf(unit: KindUnit): DiagramNode[] {
  return unit.nodes.filter(isEvent);
}

/** The ops that join `order`, the unit's events in their new order, each
 *  to the next, using the lines that joined them before. */
function chained(
  ctx: { unit: KindUnit },
  order: readonly Id[],
  added: ReadonlySet<Id> = new Set()
): Op[] {
  const { unit } = ctx;
  const events = new Set([...eventsOf(unit).map(n => n.id), ...added]);
  const lines = unit.edges.filter(e => events.has(e.from) && events.has(e.to));
  const ops: Op[] = [];
  for (let i = 0; i + 1 < order.length; i++) {
    const from = order[i] as Id;
    const to = order[i + 1] as Id;
    const line = lines[i];
    if (!line)
      ops.push({ op: 'add', edge: { id: unit.newId('edge'), from, to } });
    else if (line.from !== from || line.to !== to)
      ops.push({ op: 'update', id: line.id, set: { from, to } });
  }
  for (const line of lines.slice(Math.max(0, order.length - 1)))
    ops.push({ op: 'remove', id: line.id });
  return ops;
}

/** Arguments of the timeline's `moveEvent`. */
export interface MoveEventArgs {
  /** The event to move. Absent: the first selected. */
  id?: Id;
  /** Its turn among the other events, from 0. */
  index: number;
}

/** Moves an event to another turn among the events, and joins the chain
 *  of lines in the new order. */
const moveEvent: KindCommand<MoveEventArgs> = {
  needs: ['move'],
  run(ctx, args) {
    const { unit } = ctx;
    const id = args?.id ?? unit.selection[0];
    const events = eventsOf(unit).map(n => n.id);
    if (id === undefined || !events.includes(id)) return { ops: [] };
    const others = events.filter(e => e !== id);
    const index = Math.max(0, Math.min(others.length, args?.index ?? 0));
    const order = [...others.slice(0, index), id, ...others.slice(index)];
    if (order.every((e, i) => e === events[i])) return { ops: [] };
    // Its place in the whole document: just before the event it now
    // comes before, else just after the last.
    const at = (e: Id) => ctx.doc.nodes.findIndex(n => n.id === e);
    const now = at(id);
    const next = others[index];
    const mark = at((next ?? others.at(-1)) as Id);
    const to =
      next !== undefined
        ? now < mark
          ? mark - 1
          : mark
        : now < mark
          ? mark
          : mark + 1;
    return {
      ops: [{ op: 'reorder', id, to }, ...chained(ctx, order)],
      select: [id],
    };
  },
};

/** Arguments of the timeline's `addEvent`. */
export interface AddEventArgs {
  /** The node to add, as the palette gives it. */
  node?: NodeContent;
  /** Its turn among the events, from 0. Absent: last. */
  index?: number;
}

/** Adds an event at a turn among the events, joined into the chain. */
const addEvent: KindCommand<AddEventArgs> = {
  needs: ['connect'],
  run(ctx, args) {
    const { unit } = ctx;
    const events = eventsOf(unit).map(n => n.id);
    const index = Math.max(
      0,
      Math.min(events.length, args?.index ?? events.length)
    );
    const id = unit.newId('node');
    const next = events[index];
    const at =
      next !== undefined
        ? ctx.doc.nodes.findIndex(n => n.id === next)
        : events.length > 0
          ? ctx.doc.nodes.findIndex(n => n.id === events.at(-1)) + 1
          : ctx.doc.nodes.length;
    const order = [...events.slice(0, index), id, ...events.slice(index)];
    return {
      ops: [
        {
          op: 'add',
          node: {
            label: 'Event',
            w: 120,
            h: 40,
            ...args?.node,
            id,
            ...(unit.region === null ? {} : { group: unit.region }),
          },
          at,
        },
        ...chained(ctx, order, new Set([id])),
      ],
      select: [id],
    };
  },
};

/** Arguments of the timeline's `shiftMilestone`. */
export interface ShiftMilestoneArgs {
  id?: Id;
  /** How far off its place along the line, 0 for on it. */
  shift: number;
}

/** Slides a milestone off its place along the line, or back onto it. */
const shiftMilestone: KindCommand<ShiftMilestoneArgs> = {
  needs: ['move'],
  run(ctx, args) {
    const id = args?.id ?? ctx.unit.selection[0];
    const node = id === undefined ? undefined : ctx.unit.node(id);
    const shift = Math.round(args?.shift ?? 0);
    if (!node || shiftOf(node) === shift) return { ops: [] };
    const { shift: _was, ...rest } = node.meta ?? {};
    const meta = shift === 0 ? rest : { ...rest, shift };
    return {
      ops: [
        Object.keys(meta).length > 0
          ? { op: 'update', id: node.id, set: { meta } }
          : { op: 'update', id: node.id, unset: ['meta'] },
      ],
    };
  },
};

/** How far a milestone stands off its place. */
function shiftOf(node: DiagramNode): number {
  const shift = node.meta?.shift;
  return typeof shift === 'number' ? shift : 0;
}

/** A gap of the timeline: the turn an event dropped there takes. */
interface EventGap extends Gap {
  readonly index: number;
}

/** The gaps round `others`, the events that stay, as drawn at the press:
 *  before the first, between each two, and after the last. `here` is the
 *  turn the moved event has now, or -1 for an event being added. */
function eventGaps(
  ctx: KindContext,
  others: readonly DiagramNode[],
  here: number
): EventGap[] {
  const boxes = others
    .map(n => ctx.start.boxes.get(n.id))
    .filter((b): b is Rect => b !== undefined);
  if (boxes.length !== others.length) return [];
  const mid = (b: Rect) => b.x + b.w / 2;
  const way = ctx.direction === 'RL' ? -1 : 1;
  const top = Math.min(...boxes.map(b => b.y)) - 10;
  const bottom = Math.max(...boxes.map(b => b.y + b.h)) + 10;
  const out: EventGap[] = [];
  for (let i = 0; i <= boxes.length; i++) {
    const a = boxes[i - 1];
    const b = boxes[i];
    const x =
      a && b
        ? (mid(a) + mid(b)) / 2
        : a
          ? mid(a) + (way * EVENT_GAP) / 2
          : b
            ? mid(b) - (way * EVENT_GAP) / 2
            : 0;
    const beside = others[i - 1] ?? others[i];
    out.push({
      index: i,
      line: { from: { x, y: top }, to: { x, y: bottom } },
      here: i === here,
      ...(beside?.label
        ? {
            word: `${others[i - 1] ? ctx.words.after : ctx.words.before} ${beside.label}`,
          }
        : {}),
    });
  }
  return out;
}

/** An event moved to another turn: the gaps between the other events. */
const eventMove = between<EventGap>({
  of: (el, ctx) => {
    const node = ctx.node(el.id);
    return node !== undefined && isEvent(node) && node.shape !== 'diamond';
  },
  gaps(ctx, ids) {
    const events = eventsOf({ ...ctx, nodes: ctx.start.doc.nodes });
    const others = events.filter(n => n.id !== ids[0]);
    return eventGaps(
      ctx,
      others,
      events.findIndex(n => n.id === ids[0])
    );
  },
  apply: (gap, _ctx, ids) => ({
    command: 'moveEvent',
    args: { id: ids[0], index: gap.index },
  }),
});

/** Where a milestone's own place is along the line, as drawn at the
 *  press: its middle less how far it is slid. */
function milestoneBase(ctx: KindContext, id: Id): number {
  const b = ctx.start.boxes.get(id);
  const node = ctx.start.doc.nodes.find(n => n.id === id);
  return (b ? b.x + b.w / 2 : 0) - (node ? shiftOf(node) : 0);
}

/** A milestone slid along the line: it stops short of the events either
 *  side, and its own place pulls it back. */
const milestoneMove = slide({
  axis: 'x',
  of: (el, ctx) => ctx.node(el.id)?.shape === 'diamond',
  stops(ctx, ids) {
    const id = ids[0] as Id;
    const base = milestoneBase(ctx, id);
    const events = eventsOf(ctx);
    const at = events.findIndex(n => n.id === id);
    const way = ctx.direction === 'RL' ? -1 : 1;
    return [-1, 1].flatMap(side => {
      const beside = events[at + side * way];
      return beside
        ? [
            {
              at: base + side * MILESTONE_REACH,
              word: `${ctx.words.stopsAt} ${beside.label ?? ''}`.trim(),
            },
          ]
        : [];
    });
  },
  range(ctx, ids) {
    const base = milestoneBase(ctx, ids[0] as Id);
    return { from: base - MILESTONE_REACH, to: base + MILESTONE_REACH };
  },
  snaps: (ctx, ids) => [milestoneBase(ctx, ids[0] as Id)],
  step: 10,
  word: (value, ctx, ids) =>
    `${ctx.words.shifted} ${Math.round(value - milestoneBase(ctx, ids[0] as Id))}`,
  apply: (value, ctx, ids) => ({
    command: 'shiftMilestone',
    args: {
      id: ids[0],
      shift: Math.round(value - milestoneBase(ctx, ids[0] as Id)),
    },
  }),
});

/** Where a node dragged in lands: the gap between two events nearest the
 *  pointer, and a note nowhere. */
function addLanding(ctx: KindContext, node: AddedNode, at: { x: number }) {
  if (node.shape === 'note') return { word: ctx.words.noNotes as string };
  const gaps = eventGaps(ctx, eventsOf(ctx), -1);
  let best = gaps[0];
  for (const g of gaps)
    if (
      best &&
      Math.abs(g.line.from.x - at.x) < Math.abs(best.line.from.x - at.x)
    )
      best = g;
  if (!best) return null;
  return {
    run: { command: 'addEvent', args: { node, index: best.index } },
    line: best.line,
    ...(best.word !== undefined ? { word: best.word } : {}),
  };
}

/** How far from an event its handles stand, in screen pixels. */
export const HANDLE_OFF = 18;

/** The timeline's handles: a plus after its last event, which adds the
 *  next one and shows under the pointer too, and under a selected
 *  milestone a grip that slides it along the line. */
function handlesOf(ctx: KindContext, thing: KindThing): KindHandle[] {
  const node = ctx.node(thing.id);
  if (!node || !isEvent(node)) return [];
  const { box } = thing;
  const back = ctx.direction === 'RL';
  const out: KindHandle[] = [];
  if (eventsOf(ctx).at(-1)?.id === thing.id)
    out.push({
      name: 'addEvent',
      at: { x: back ? box.x : box.x + box.w, y: box.y + box.h / 2 },
      offset: { x: back ? -HANDLE_OFF : HANDLE_OFF, y: 0 },
      run: 'addAfter',
    });
  if (thing.selected && node.shape === 'diamond')
    out.push({
      name: 'shiftMilestone',
      at: { x: box.x + box.w / 2, y: box.y + box.h },
      offset: { x: 0, y: HANDLE_OFF },
      grip: 'slide',
    });
  return out;
}

/** A milestone's look by where it stands: one that ends the timeline is
 *  filled with its colour and bold, any other is as it is. */
function lookOf(
  node: DiagramNode,
  ctx: { doc: DiagramDoc }
): KindLook | undefined {
  if (node.shape !== 'diamond') return undefined;
  const last = ctx.doc.nodes.filter(isEvent).at(-1);
  return last?.id === node.id
    ? { fill: 'solid', style: { fontWeight: 700 } }
    : undefined;
}

/** The timeline's places, worked out at once. */
function placed(doc: DiagramDoc): LayoutResult {
  const back = doc.direction === 'RL';
  let i = 0;
  const nodes = doc.nodes.map(n =>
    n.hidden
      ? n
      : { ...n, x: (back ? -1 : 1) * EVENT_GAP * i++ + shiftOf(n), y: 0 }
  );
  return { doc: { ...doc, nodes } };
}

/* The timeline's own text: `timeline:` on the first line, then one event
   a line. The nth event is `event:<n>` and the line from it to the next
   `next:<n>`, so text that grows gives each event the id it had. */

/** The first line of a timeline's text. */
export const TIMELINE_HEADER = 'timeline:';

function readTimeline(text: string, options: KindReadOptions): KindRead | null {
  const lines = text.split(/\r?\n/);
  // While text arrives, its last line may be cut short.
  if (options.streaming && !/\n$/.test(text)) lines.pop();
  const own = lines.map(l => l.trim()).filter(l => l !== '');
  if (own[0] !== TIMELINE_HEADER) return null;
  const events = own.slice(1);
  return {
    doc: {
      version: 1,
      kind: 'custom:timeline',
      nodes: events.map((label, i) => ({
        id: `event:${i + 1}`,
        label,
        w: 120,
        h: 40,
      })),
      edges: events.slice(1).map((_, i) => ({
        id: `next:${i + 1}`,
        from: `event:${i + 1}`,
        to: `event:${i + 2}`,
      })),
    },
  };
}

function writeTimeline(doc: DiagramDoc): string {
  const events = doc.nodes.filter(n => !n.meta?.about);
  return [
    TIMELINE_HEADER,
    ...events.map(n => (n.label ?? '').replace(/\s+/g, ' ').trim()),
    '',
  ].join('\n');
}

/** Whether a node of a timeline is one of its events: not a note on
 *  one. */
function isEvent(node: DiagramNode): boolean {
  return !node.meta?.about;
}

/** The timeline: events left to right, or right to left under `RL`. */
export const TIMELINE: Kind = defineKind({
  name: 'custom:timeline',
  label: 'Timeline',
  words: {
    addAfter: 'Add event after',
    addMilestone: 'Add milestone after',
    setMilestone: 'Make milestone',
    milestone: 'Milestone',
    event: 'Event',
    runs: 'It runs from',
    to: 'to',
    moveEvent: 'Move event',
    addEvent: 'Add event',
    shiftMilestone: 'Slide milestone',
    before: 'Before',
    after: 'After',
    stopsAt: 'Stops at',
    shifted: 'Off its place by',
    noNotes: 'A note belongs on an event.',
    joined: 'A timeline joins its own events.',
  },
  describe(doc, words) {
    const events = doc.nodes.filter(isEvent);
    const first = events[0]?.label;
    const last = events.at(-1)?.label;
    return first && last && events.length > 1
      ? [`${words.runs} ${first} ${words.to} ${last}.`]
      : [];
  },
  rules: {
    named: {
      check: doc =>
        doc.nodes.flatMap((n, i) =>
          isEvent(n) && !n.label?.trim()
            ? [
                {
                  path: `nodes[${i}].label`,
                  code: 'custom:unnamed-event',
                  message: 'Every event needs a name.',
                },
              ]
            : []
        ),
    },
  },
  layout: {
    run: async doc => placed(doc),
    runNow: doc => placed(doc),
  },
  editing: { byPosition: false, bends: false },
  look: lookOf,
  read: readTimeline,
  write: writeTimeline,
});

/** The timeline as an editor is given it: with its commands, its keys,
 *  what its things need, the nodes it offers, and its rows in the menu
 *  and the inspector. */
export const EDITED_TIMELINE: Kind = defineKind({
  extends: TIMELINE,
  name: TIMELINE.name,
  editing: {
    needs(_unit, element) {
      const about = element.meta?.about;
      return typeof about === 'string' ? [about] : [];
    },
    moves: {
      event: eventMove,
      milestone: milestoneMove,
      // The same slide, from the grip under a selected milestone.
      slide: { ...milestoneMove, grip: 'slide' },
    },
    add: (ctx, node, pointer) => addLanding(ctx, node, pointer.at),
    // A line drawn onto another event joins nothing, and says why.
    connect: (ctx, from, pointer) => {
      const over = ctx.hit(pointer.at);
      return over !== undefined && over !== from && ctx.node(over)
        ? { into: over, word: ctx.words.joined as string }
        : null;
    },
  },
  handles: handlesOf,
  commands: {
    addAfter,
    setMilestone,
    moveEvent,
    addEvent,
    shiftMilestone,
    deleteElements: deleteEvents,
  } satisfies KindCommands,
  nodes: {
    event: { shape: 'round', label: 'Event', w: 120, h: 40 },
    milestone: { shape: 'diamond', label: 'Milestone', w: 120, h: 40 },
  },
  menu: [
    { command: 'addAfter' },
    {
      command: 'addAfter',
      args: { label: 'Milestone' },
      label: 'addMilestone',
    },
  ],
  panel: [
    {
      field: 'milestone',
      type: 'switch',
      read: (element, unit) => {
        const node = unit.node(element.id);
        return node && isEvent(node) ? node.shape === 'diamond' : undefined;
      },
      command: 'setMilestone',
    },
  ],
  keys: {
    Enter: 'addAfter',
    'Shift+Enter': { command: 'addAfter', args: { label: 'Milestone' } },
  },
});

/** Three events in a row, each joined to the next. */
export function timelineDoc(more: Partial<DiagramDoc> = {}): DiagramDoc {
  return {
    version: 1,
    kind: 'custom:timeline',
    nodes: [
      { id: 'founded', label: 'Founded', w: 120, h: 40 },
      { id: 'launch', label: 'Launch', w: 120, h: 40 },
      { id: 'today', label: 'Today', w: 120, h: 40 },
    ],
    edges: [
      { id: 'e1', from: 'founded', to: 'launch' },
      { id: 'e2', from: 'launch', to: 'today' },
    ],
    ...more,
  };
}
