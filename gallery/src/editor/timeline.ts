/* A kind of the page's own, given to the editor with `?kind`: a
   timeline, its events in a row, which brings a row to the context menu,
   a field to the inspector, two nodes to the tool rail, and a move that
   takes an event to another turn by a drag or an arrow key. It shows a
   plus beside its last event that adds one, and a grip under a selected
   milestone that slides it along the line, and it draws the milestone
   that ends the timeline filled and bold. */

import type { KindLookContext } from '@drawsmith/core';
import {
  type DiagramDoc,
  type DiagramNode,
  defineKind,
  type Kind,
  type KindContext,
  type KindHandle,
  type KindLook,
  type KindThing,
} from '@drawsmith/core';
import type { KindCommands, Op } from '@drawsmith/core/edit';
import { between, type Gap, slide } from '@drawsmith/core/kind-kit';

/** How far apart two events stand. */
const GAP = 200;
/** How far a milestone slides off its place, either way. */
const REACH = 40;
/** How far from its event a handle stands, on screen. */
const HANDLE_OFF = 18;

/** How far a milestone stands off its place. */
function shiftOf(node: DiagramNode | undefined): number {
  const shift = node?.meta?.shift;
  return typeof shift === 'number' ? shift : 0;
}

/** The timeline's commands: an event after the selected one, joined into
 *  the chain, and a switch between an event and a milestone. */
const commands = {
  addAfter: {
    run(ctx) {
      const { unit } = ctx;
      const at = unit.selection.find(id => unit.node(id));
      if (at === undefined) return { ops: [] };
      const id = unit.newId('node');
      const next = unit.edges.find(e => e.from === at);
      const ops: Op[] = [
        {
          op: 'add',
          node: { id, label: 'Event', w: 120, h: 40 },
          at: ctx.doc.nodes.findIndex(n => n.id === at) + 1,
        },
        { op: 'add', edge: { id: unit.newId('edge'), from: at, to: id } },
      ];
      if (next) ops.push({ op: 'update', id: next.id, set: { from: id } });
      return { ops, select: [id] };
    },
  },
  setMilestone: {
    run(ctx, args: { value: boolean }) {
      const shape = args.value ? 'diamond' : 'round';
      return {
        ops: ctx.unit.selection.flatMap(id =>
          ctx.unit.node(id)?.shape === shape
            ? []
            : [{ op: 'update' as const, id, set: { shape } }]
        ),
      };
    },
  },
  moveEvent: {
    needs: ['move'],
    run(ctx, args: { id: string; index: number }) {
      const { unit } = ctx;
      const others = unit.nodes.map(n => n.id).filter(id => id !== args.id);
      if (others.length === unit.nodes.length) return { ops: [] };
      const order = [
        ...others.slice(0, args.index),
        args.id,
        ...others.slice(args.index),
      ];
      // The lines join the events in their new order.
      const ops: Op[] = [
        ...unit.edges.map(e => ({ op: 'remove' as const, id: e.id })),
        {
          op: 'reorder',
          id: args.id,
          // Among the whole document's nodes, where the unit's begin.
          to:
            ctx.doc.nodes.findIndex(n => n.id === unit.nodes[0]?.id) +
            args.index,
        },
        ...order.slice(1).map((to, i) => ({
          op: 'add' as const,
          edge: { id: unit.newId('edge'), from: order[i] as string, to },
        })),
      ];
      return { ops, select: [args.id] };
    },
  },
  shiftMilestone: {
    needs: ['move'],
    run(ctx, args: { id: string; shift: number }) {
      const node = ctx.unit.node(args.id);
      const shift = Math.round(args.shift);
      if (!node || shiftOf(node) === shift) return { ops: [] };
      return {
        ops: [
          { op: 'update', id: node.id, set: { meta: { ...node.meta, shift } } },
        ],
      };
    },
  },
} satisfies KindCommands;

/** Where a milestone's middle is with no shift, as drawn at the press. */
function baseOf(ctx: KindContext, id: string): number {
  const b = ctx.start.boxes.get(id);
  return (b ? b.x + b.w / 2 : 0) - shiftOf(ctx.node(id));
}

/** A milestone slid along the line by its grip: a little either way, its
 *  own place pulling it back. */
const slideMilestone = slide({
  axis: 'x',
  grip: 'slide',
  of: (el, ctx) => ctx.node(el.id)?.shape === 'diamond',
  range(ctx, ids) {
    const base = baseOf(ctx, ids[0] as string);
    return { from: base - REACH, to: base + REACH };
  },
  snaps: (ctx, ids) => [baseOf(ctx, ids[0] as string)],
  step: 10,
  word: (value, ctx, ids) =>
    `${ctx.words.shifted} ${Math.round(value - baseOf(ctx, ids[0] as string))}`,
  apply: (value, ctx, ids) => ({
    command: 'shiftMilestone',
    args: {
      id: ids[0],
      shift: Math.round(value - baseOf(ctx, ids[0] as string)),
    },
  }),
});

/** The handles of an event: a plus beside the last one, selected or under
 *  the pointer, that adds an event after it, and a grip under a selected
 *  milestone that slides it. */
function handles(ctx: KindContext, thing: KindThing): KindHandle[] {
  const node = ctx.node(thing.id);
  if (!node) return [];
  const { box } = thing;
  const out: KindHandle[] = [];
  if (ctx.nodes.at(-1)?.id === node.id)
    out.push({
      name: 'addEvent',
      label: 'addAfter',
      glyph: 'plus',
      at: { x: box.x + box.w, y: box.y + box.h / 2 },
      offset: { x: HANDLE_OFF, y: 0 },
      run: 'addAfter',
    });
  if (thing.selected && node.shape === 'diamond')
    out.push({
      name: 'slideMilestone',
      glyph: 'grip',
      at: { x: box.x + box.w / 2, y: box.y + box.h },
      offset: { x: 0, y: HANDLE_OFF },
      grip: 'slide',
    });
  return out;
}

/** A milestone that ends the timeline is filled with its colour and
 *  bold; every other event is as it is. */
function look(node: DiagramNode, ctx: KindLookContext): KindLook | undefined {
  return node.shape === 'diamond' && ctx.doc.nodes.at(-1)?.id === node.id
    ? { fill: 'solid', style: { fontWeight: 700 } }
    : undefined;
}

/** A turn among the events that stay. */
interface Turn extends Gap {
  readonly index: number;
}

/** An event dragged to the gap between two others, or past either end. */
const event = between<Turn>({
  gaps(ctx, ids) {
    const all = ctx.start.doc.nodes.map(n => n.id);
    const others = all.filter(id => id !== ids[0]);
    const mid = (id: string | undefined) => {
      const b = id === undefined ? undefined : ctx.start.boxes.get(id);
      return b ? b.x + b.w / 2 : undefined;
    };
    const box = ctx.start.boxes.get(ids[0] as string);
    const top = (box?.y ?? 0) - 12;
    const bottom = (box?.y ?? 0) + (box?.h ?? 0) + 12;
    return others.concat('').map((_, index) => {
      const before = mid(others[index - 1]);
      const after = mid(others[index]);
      const x =
        before !== undefined && after !== undefined
          ? (before + after) / 2
          : before !== undefined
            ? before + GAP / 2
            : (after ?? 0) - GAP / 2;
      const beside = ctx.start.doc.nodes.find(
        n => n.id === (others[index - 1] ?? others[index])
      );
      return {
        index,
        line: { from: { x, y: top }, to: { x, y: bottom } },
        word: `${others[index - 1] ? ctx.words.after : ctx.words.before} ${beside?.label ?? ''}`,
        here: index === all.indexOf(ids[0] as string),
      };
    });
  },
  apply: (gap, _ctx, ids) => ({
    command: 'moveEvent',
    args: { id: ids[0], index: gap.index },
  }),
});

export const TIMELINE: Kind = defineKind({
  name: 'custom:timeline',
  label: 'Timeline',
  words: {
    addAfter: 'Add event after',
    setMilestone: 'Make milestone',
    milestone: 'Milestone',
    event: 'Event',
    moveEvent: 'Move event',
    before: 'Before',
    after: 'After',
    shiftMilestone: 'Slide milestone',
    slideMilestone: 'Slide milestone',
    shifted: 'Off its place by',
  },
  layout: {
    async run(doc) {
      let i = 0;
      return {
        doc: {
          ...doc,
          nodes: doc.nodes.map(n => ({
            ...n,
            x: GAP * i++ + shiftOf(n),
            y: 0,
          })),
        },
      };
    },
  },
  editing: {
    byPosition: false,
    bends: false,
    moves: { event, slideMilestone },
  },
  handles,
  look,
  commands,
  // Keys of its own, which the shortcuts dialog lists under its name.
  keys: {
    'Alt+N': 'addAfter',
    'Alt+M': { command: 'setMilestone', args: { value: true } },
  },
  nodes: {
    event: { shape: 'round', label: 'Event', w: 120, h: 40 },
    milestone: { shape: 'diamond', label: 'Milestone', w: 120, h: 40 },
  },
  menu: [{ command: 'addAfter' }],
  panel: [
    {
      field: 'milestone',
      type: 'switch',
      read: (element, unit) => {
        const node = unit.node(element.id);
        return node ? node.shape === 'diamond' : undefined;
      },
      command: 'setMilestone',
    },
  ],
});

/** Three events, each joined to the next. */
export const TIMELINE_DOC: DiagramDoc = {
  version: 1,
  kind: 'custom:timeline',
  nodes: [
    { id: 'founded', label: 'Founded', shape: 'round', w: 120, h: 40 },
    { id: 'launch', label: 'Launch', shape: 'round', w: 120, h: 40 },
    { id: 'today', label: 'Today', shape: 'round', w: 120, h: 40 },
  ],
  edges: [
    { id: 'e1', from: 'founded', to: 'launch' },
    { id: 'e2', from: 'launch', to: 'today' },
  ],
};
