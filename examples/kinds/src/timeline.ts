/*
 * A timeline, written as a host writes a kind: events stand in a row in
 * the order the document holds them, each joined to the next by a line,
 * and a milestone is an event drawn as a diamond. A person drags an event
 * to another turn or moves it with the arrow keys, adds one with Enter or
 * the plus after the last, and the timeline reads and writes a small text
 * of its own. It imports only the library's published entries.
 */

import {
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  defineKind,
  type Id,
  type Kind,
  type KindContext,
  type KindRead,
  type KindReadOptions,
  type KindUnit,
} from '@drawsmith/core';
import {
  deleteElements,
  type KindCommand,
  type KindCommands,
  type Op,
} from '@drawsmith/core/edit';
import {
  between,
  fillWord,
  type Gap,
  type Place,
  placed,
} from '@drawsmith/core/kind-kit';

/** The kind's name, as a document of it writes in `kind`. */
export const TIMELINE_KIND = 'custom:timeline';

/** The room between two events. */
const GAP = 64;
/** The size of a new event. */
const EVENT = { w: 140, h: 44 } as const;

/** Whether a node is a milestone. */
export function isMilestone(node: DiagramNode): boolean {
  return node.shape === 'diamond';
}

/** The lines that join each event to the next, in order: those whose two
 *  ends are events. */
function chainOf(unit: KindUnit): DiagramEdge[] {
  return unit.edges.filter(e => unit.node(e.from) && unit.node(e.to));
}

/** The ops that join `order`, the events in their new order, each to the
 *  next, reusing the lines that joined them before. */
function rechained(unit: KindUnit, order: readonly Id[]): Op[] {
  const lines = chainOf(unit);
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

/** Where the event `id` goes so that it stands at `index` among `order`:
 *  the index in the whole document's nodes a `reorder` op takes. */
function placeIn(doc: DiagramDoc, order: readonly Id[], index: number): number {
  const next = order[index + 1];
  const at = (id: Id) => doc.nodes.findIndex(n => n.id === id);
  if (next !== undefined) return at(next);
  return at(order[index - 1] as Id) + 1;
}

/** Arguments of `addEvent`. */
export interface AddEventArgs {
  /** The node to add, as the tool bar or a drop gives it. Absent: an
   *  event called `Event`. */
  readonly node?: { readonly label?: string; readonly shape?: string };
  /** Its turn among the events, from 0. Absent: after the selected event,
   *  else last. */
  readonly index?: number;
}

/** Adds an event at a turn, joined into the chain, and selects it. */
const addEvent: KindCommand<AddEventArgs> = {
  needs: ['connect'],
  run(ctx, args) {
    const { unit } = ctx;
    const events = unit.nodes.map(n => n.id);
    const after = unit.selection.findLast(id => unit.node(id));
    const index = Math.max(
      0,
      Math.min(
        events.length,
        args?.index ??
          (after !== undefined ? events.indexOf(after) + 1 : events.length)
      )
    );
    const id = unit.newId('node');
    const order = [...events.slice(0, index), id, ...events.slice(index)];
    const next = events[index];
    const at =
      next !== undefined
        ? ctx.doc.nodes.findIndex(n => n.id === next)
        : ctx.doc.nodes.length;
    const node: DiagramNode = {
      id,
      label: args?.node?.label ?? 'Event',
      ...(args?.node?.shape === 'diamond' ? { shape: 'diamond' } : {}),
      ...(unit.region !== null ? { group: unit.region } : {}),
    };
    const lines = rechained(unit, order);
    return { ops: [{ op: 'add', node, at }, ...lines], select: [id] };
  },
};

/** Arguments of `moveEvent`. */
export interface MoveEventArgs {
  /** The event. Absent: the first selected. */
  readonly id?: Id;
  /** Its new turn among the other events, from 0. */
  readonly index: number;
}

/** Moves an event to another turn and joins the chain in the new order. */
const moveEvent: KindCommand<MoveEventArgs> = {
  needs: ['move'],
  run(ctx, args) {
    const { unit } = ctx;
    const id = args?.id ?? unit.selection[0];
    const events = unit.nodes.map(n => n.id);
    if (id === undefined || !events.includes(id)) return { ops: [] };
    const others = events.filter(e => e !== id);
    const index = Math.max(0, Math.min(others.length, args?.index ?? 0));
    const order = [...others.slice(0, index), id, ...others.slice(index)];
    if (order.every((e, i) => e === events[i])) return { ops: [] };
    const without = {
      ...ctx.doc,
      nodes: ctx.doc.nodes.filter(n => n.id !== id),
    };
    return {
      ops: [
        { op: 'reorder', id, to: placeIn(without, order, index) },
        ...rechained(unit, order),
      ],
      select: [id],
    };
  },
};

/** Makes the selected events milestones, or plain events again, as the
 *  panel's switch gives `value`. */
const setMilestone: KindCommand<{ readonly value: boolean }> = {
  run(ctx, args) {
    const { unit } = ctx;
    const ops: Op[] = [];
    for (const id of unit.selection) {
      const node = unit.node(id);
      if (!node || isMilestone(node) === args.value) continue;
      ops.push(
        args.value
          ? { op: 'update', id, set: { shape: 'diamond' } }
          : { op: 'update', id, unset: ['shape'] }
      );
    }
    return { ops };
  },
};

/** The timeline's own delete: the editor's, then the events either side
 *  of those taken away are joined, so the chain stays whole. A line taken
 *  away alone is joined again: the lines are the timeline's own. */
const deleteEvents: NonNullable<KindCommands['deleteElements']> = {
  run(ctx, args) {
    const out = deleteElements(ctx, args);
    const going = new Set(
      out.ops.flatMap(op => (op.op === 'remove' ? [op.id] : []))
    );
    const { unit } = ctx;
    if (going.size === 0) return out;
    const order = unit.nodes.map(n => n.id).filter(id => !going.has(id));
    const kept: KindUnit = {
      ...unit,
      edges: unit.edges.filter(e => !going.has(e.id)),
    };
    // The lines that stay, joined again in order; the editor's delete has
    // already taken those of the events that went.
    const lines = chainOf(kept).filter(
      e => !going.has(e.from) && !going.has(e.to)
    );
    return {
      ...out,
      ops: [...out.ops, ...rechained({ ...kept, edges: lines }, order)],
    };
  },
};

/** A gap an event dragged there lands in: its turn among the others. */
interface Turn extends Gap {
  readonly index: number;
}

/** The gaps round the events that stay, as drawn at the press: before
 *  the first, between each two and after the last. */
function turns(ctx: KindContext, moved: Id | undefined): Turn[] {
  const events = ctx.start.doc.nodes;
  const others = events.filter(n => n.id !== moved);
  const boxes = others.map(n => ctx.start.boxes.get(n.id));
  if (boxes.some(b => b === undefined) || others.length === 0) return [];
  const drawn = boxes as NonNullable<(typeof boxes)[number]>[];
  const top = Math.min(...drawn.map(b => b.y)) - 12;
  const bottom = Math.max(...drawn.map(b => b.y + b.h)) + 12;
  const here = events.findIndex(n => n.id === moved);
  const out: Turn[] = [];
  for (let i = 0; i <= others.length; i++)
    out.push(gapAt(ctx, others, drawn, i, top, bottom, here));
  return out;
}

/** The gap before the event at `index` of `others`, or after the last. */
function gapAt(
  ctx: KindContext,
  others: readonly DiagramNode[],
  boxes: readonly { x: number; w: number }[],
  index: number,
  top: number,
  bottom: number,
  here: number
): Turn {
  const a = boxes[index - 1];
  const b = boxes[index];
  const x =
    a && b
      ? (a.x + a.w + b.x) / 2
      : a
        ? a.x + a.w + GAP / 2
        : (b?.x ?? 0) - GAP / 2;
  const beside = others[index - 1] ?? others[index];
  const word = fillWord(
    ctx.words[others[index - 1] ? 'after' : 'before'] ?? '',
    { name: beside?.label ?? '' }
  );
  return {
    index,
    line: { from: { x, y: top }, to: { x, y: bottom } },
    here: index === here,
    word,
  };
}

/** An event dragged, or moved by an arrow key, to another turn. */
const eventMove = between<Turn>({
  of: (el, ctx) => ctx.node(el.id) !== undefined && !ctx.locked(el.id),
  gaps: (ctx, ids) => turns(ctx, ids[0]),
  apply: (turn, _ctx, ids) => ({
    command: 'moveEvent',
    args: { id: ids[0], index: turn.index },
  }),
});

/** The timeline's places: each event after the one before, `GAP` apart,
 *  at the size measuring gave it, its middle on one line. */
function layOut(
  doc: DiagramDoc,
  sizes: readonly { id: Id; w: number; h: number }[]
): DiagramDoc {
  const size = new Map(sizes.map(s => [s.id, s]));
  const back = doc.direction === 'RL';
  const places: Record<Id, Place> = {};
  let x = 0;
  for (const n of doc.nodes) {
    if (n.hidden) continue;
    const s = size.get(n.id) ?? { w: n.w ?? EVENT.w, h: n.h ?? EVENT.h };
    places[n.id] = { x: back ? -x - s.w : x, y: -s.h / 2 };
    x += s.w + GAP;
  }
  return placed(doc, places);
}

/* The timeline's text: `timeline:` and a title on the first line, then one
   event a line, `- ` for an event and `* ` for a milestone. The nth event
   is `event:<n>` and the line from it to the next `next:<n>`, so text that
   grows gives each event the id it had. */

function readTimeline(text: string, options: KindReadOptions): KindRead | null {
  const lines = text.split(/\r?\n/);
  if (options.streaming && !text.endsWith('\n')) lines.pop();
  const own = lines.map(l => l.trim()).filter(l => l !== '');
  if (!own[0]?.startsWith('timeline:')) return null;
  const events = own
    .slice(1)
    .filter(l => /^[-*]\s/.test(l))
    .map(l => ({ label: l.slice(2).trim(), milestone: l.startsWith('*') }));
  const title = own[0].slice('timeline:'.length).trim();
  return {
    doc: {
      version: 1,
      kind: TIMELINE_KIND,
      ...(title ? { meta: { title } } : {}),
      nodes: events.map((e, i) => ({
        id: `event:${i + 1}`,
        label: e.label,
        ...(e.milestone ? { shape: 'diamond' as const } : {}),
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
  const title = typeof doc.meta?.title === 'string' ? ` ${doc.meta.title}` : '';
  return [
    `timeline:${title}`,
    ...doc.nodes.map(
      n =>
        `${isMilestone(n) ? '*' : '-'} ${(n.label ?? '').replace(/\s+/g, ' ').trim()}`
    ),
    '',
  ].join('\n');
}

/** The timeline. */
export const timeline: Kind = defineKind({
  name: TIMELINE_KIND,
  label: 'Timeline',
  words: {
    addAfter: 'Add event after',
    addMilestone: 'Add milestone after',
    addEvent: 'Add event',
    moveEvent: 'Move event',
    setMilestone: 'Make milestone',
    milestone: 'Milestone',
    event: 'Event',
    plus: 'Add an event at the end',
    before: 'Before {name}',
    after: 'After {name}',
    joined: 'A timeline joins its own events, one after another.',
    runs: 'It runs from {first} to {last}, with {count} events.',
    keysHelp:
      'Timeline. Enter adds an event after the selected one, the arrow keys move it.',
  },
  nodes: {
    event: { shape: 'round', label: 'Event' },
    milestone: { shape: 'diamond', label: 'Milestone' },
  },
  layout: {
    run: async (doc, { sizes }) => ({ doc: layOut(doc, sizes.nodes) }),
    runNow: (doc, { sizes }) => ({ doc: layOut(doc, sizes.nodes) }),
  },
  editing: {
    byPosition: false,
    bends: false,
    moves: { event: eventMove },
    // A node put down lands in the gap nearest the pointer.
    add(ctx, node, pointer) {
      const all = turns(ctx, undefined);
      let best: Turn | undefined;
      for (const t of all)
        if (
          !best ||
          Math.abs(t.line.from.x - pointer.at.x) <
            Math.abs(best.line.from.x - pointer.at.x)
        )
          best = t;
      return {
        run: {
          command: 'addEvent',
          args: { node, ...(best ? { index: best.index } : {}) },
        },
        ...(best ? { line: best.line, word: best.word ?? '' } : {}),
      };
    },
    // Lines are the timeline's own: a line drawn by hand joins nothing.
    connect: ctx => ({ word: ctx.words.joined ?? '' }),
  },
  commands: {
    addEvent,
    addAfter: addEvent,
    moveEvent,
    setMilestone,
    deleteElements: deleteEvents,
  } satisfies KindCommands,
  keys: {
    Enter: 'addAfter',
    'Shift+Enter': {
      command: 'addAfter',
      args: { node: { label: 'Milestone', shape: 'diamond' } },
    },
  },
  menu: [
    { command: 'addAfter' },
    {
      command: 'addAfter',
      args: { node: { label: 'Milestone', shape: 'diamond' } },
      label: 'addMilestone',
    },
  ],
  panel: [
    {
      field: 'milestone',
      type: 'switch',
      read: (element, unit) => {
        const node = unit.node(element.id);
        return node ? isMilestone(node) : undefined;
      },
      command: 'setMilestone',
    },
  ],
  // A plus after the last event adds the next one.
  handles(ctx, thing) {
    if (ctx.nodes.at(-1)?.id !== thing.id) return [];
    const { box } = thing;
    const back = ctx.direction === 'RL';
    return [
      {
        name: 'plus',
        at: { x: back ? box.x : box.x + box.w, y: box.y + box.h / 2 },
        offset: { x: back ? -20 : 20, y: 0 },
        run: { command: 'addEvent', args: {} },
      },
    ];
  },
  describe(doc, words) {
    const first = doc.nodes[0]?.label;
    const last = doc.nodes.at(-1)?.label;
    if (!first || !last || doc.nodes.length < 2) return [];
    return [
      fillWord(words.runs ?? '', { first, last, count: doc.nodes.length }),
    ];
  },
  rules: {
    named: {
      check: doc =>
        doc.nodes.flatMap((n, i) =>
          n.label?.trim()
            ? []
            : [
                {
                  path: `nodes[${i}].label`,
                  code: 'custom:unnamed-event',
                  message: 'Every event needs a name.',
                },
              ]
        ),
    },
  },
  read: readTimeline,
  write: writeTimeline,
});

/** The timeline the page opens with. */
export const SAMPLE_TIMELINE = `timeline: Our first year
- Idea
- First sketch
* Funded
- Beta
* Launch
`;
