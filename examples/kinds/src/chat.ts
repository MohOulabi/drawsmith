/*
 * A conversation drawn as a sequence of messages, written as a host
 * writes a kind: each person is a column with a line down from their
 * name, and each message is a line across from one column to another,
 * one row each, in the order the document holds them. The kind keeps no
 * field of its own: people stand in `nodes` order and messages in `edges`
 * order, so order is the truth. A reply is a dashed line with an open
 * head.
 *
 * Its layout is its own and draws its own lines, so nothing here is the
 * library's built-in sequence diagram: a person's shape is the kind's own
 * `custom:participant`, which the kind brings, and a message is a plain
 * line.
 */

import {
  DEFAULT_CORNERS,
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  defineKind,
  type EdgePath,
  type Id,
  type Kind,
  type KindContext,
  type KindRead,
  type KindReadOptions,
  type KindUnit,
  type Landing,
  type LayoutResult,
  type Move,
  type Point,
  type Pointer,
  type Rect,
  type ShapeDefinition,
  type Sizes,
} from '@drawsmith/core';
import type { KindCommand, KindCommands, Op } from '@drawsmith/core/edit';
import {
  between,
  fillWord,
  type Gap,
  nearestTo,
  type Place,
  placed,
  turnAt,
} from '@drawsmith/core/kind-kit';

/** The kind's name, as a document of it writes in `kind`. */
export const CHAT_KIND = 'custom:chat';
/** The shape a person is drawn with. */
export const PARTICIPANT = 'custom:participant';

/** The height of a person's name box. */
const HEAD = 44;
/** The room from the name box to the first message. */
const FIRST = 40;
/** The room between two messages. */
const ROW = 52;
/** How far a message to oneself reaches out, and how far down it comes. */
const LOOP = { w: 36, h: 22 } as const;
/** The least room between two columns, past their name boxes. */
const APART = 56;
/** The room a label keeps from the line under it. */
const ABOVE = 4;

/**
 * A person: the name box at the top and, below it, a line as long as the
 * conversation. The outline is the name box alone. The line is a part
 * named `stem`, so a press on it is a press on the person, which the
 * kind's `send` move takes: a message is drawn from there.
 */
export const participant: ShapeDefinition = {
  name: PARTICIPANT,
  size: { w: 120, h: HEAD },
  icon: false,
  standIn: 'rect',
  outline(w, _h, _node, corners = DEFAULT_CORNERS) {
    const r = Math.min(corners.round, HEAD / 2);
    return `M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${HEAD - r}Q${w} ${HEAD} ${w - r} ${HEAD}H${r}Q0 ${HEAD} 0 ${HEAD - r}V${r}Q0 0 ${r} 0Z`;
  },
  parts: (w, h) =>
    h > HEAD
      ? [
          {
            type: 'line',
            x1: w / 2,
            y1: HEAD,
            x2: w / 2,
            y2: h,
            opacity: 0.5,
            name: 'stem',
          },
        ]
      : [],
  label: w => ({ x: 0, y: 0, w, h: HEAD }),
};

/** Whether a node is one of the people. */
function isPerson(node: DiagramNode | undefined): node is DiagramNode {
  return node !== undefined && !node.hidden;
}

/** Whether a line is a reply. */
export function isReply(edge: DiagramEdge): boolean {
  return edge.dash === true;
}

/* The layout. Columns stand in `nodes` order, each far enough from the
   last for its name box and the words of every message between the two.
   Messages take a row each in `edges` order. Each person's box runs from
   the top of their name to below the last message, so the line under it
   is part of its shape. */

interface Laid {
  readonly doc: DiagramDoc;
  readonly edges: EdgePath[];
  /** The middle of each column, by person. */
  readonly columns: Map<Id, number>;
  /** The row of each message. */
  readonly rows: Map<Id, number>;
}

function layOut(doc: DiagramDoc, sizes: Sizes): Laid {
  const size = new Map(sizes.nodes.map(s => [s.id, s]));
  const label = new Map(sizes.edgeLabels.map(s => [s.id, s.label]));
  const people = doc.nodes.filter(isPerson);
  const turn = new Map(people.map((n, i) => [n.id, i]));
  const widthOf = (n: DiagramNode) => size.get(n.id)?.w ?? n.w ?? 120;
  const messages = doc.edges.filter(
    e => !e.hidden && turn.has(e.from) && turn.has(e.to)
  );
  // The room each gap between two columns needs for the words of the
  // messages that cross it alone, or loop out into it.
  const need = new Array<number>(people.length).fill(0);
  for (const e of messages) {
    const w = label.get(e.id)?.w ?? 0;
    const a = turn.get(e.from) as number;
    const b = turn.get(e.to) as number;
    if (a === b) need[a] = Math.max(need[a] ?? 0, w + LOOP.w + 24);
    else if (Math.abs(a - b) === 1) {
      const gap = Math.min(a, b);
      need[gap] = Math.max(need[gap] ?? 0, w + 24);
    }
  }
  const back = doc.direction === 'RL';
  const columns = new Map<Id, number>();
  let x = 0;
  people.forEach((n, i) => {
    if (i > 0) {
      const before = people[i - 1] as DiagramNode;
      x += Math.max(
        widthOf(before) / 2 + widthOf(n) / 2 + APART,
        need[i - 1] ?? 0
      );
    }
    columns.set(n.id, back ? -x : x);
  });
  const rows = new Map<Id, number>();
  let y = HEAD + FIRST;
  for (const e of messages) {
    rows.set(e.id, y);
    y += ROW + (e.from === e.to ? LOOP.h : 0);
  }
  const bottom = messages.length > 0 ? y - ROW + 24 : HEAD + FIRST;
  const places: Record<Id, Place> = {};
  for (const n of people) {
    const w = widthOf(n);
    places[n.id] = {
      x: (columns.get(n.id) as number) - w / 2,
      y: 0,
      w,
      h: bottom,
    };
  }
  const edges = messages.map((e): EdgePath => {
    const from = columns.get(e.from) as number;
    const to = columns.get(e.to) as number;
    const at = rows.get(e.id) as number;
    const words = label.get(e.id);
    if (from === to) {
      const out = back ? -LOOP.w : LOOP.w;
      return {
        id: e.id,
        points: [
          { x: from, y: at },
          { x: from + out, y: at },
          { x: from + out, y: at + LOOP.h },
          { x: from, y: at + LOOP.h },
        ],
        ...(words
          ? {
              label: {
                x: back ? from + out - 8 - words.w : from + out + 8,
                y: at + LOOP.h / 2 - words.h / 2,
                w: words.w,
                h: words.h,
              },
            }
          : {}),
      };
    }
    return {
      id: e.id,
      points: [
        { x: from, y: at },
        { x: to, y: at },
      ],
      ...(words
        ? {
            label: {
              x: (from + to) / 2 - words.w / 2,
              y: at - ABOVE - words.h,
              w: words.w,
              h: words.h,
            },
          }
        : {}),
    };
  });
  return { doc: placed(doc, places), edges, columns, rows };
}

function layoutResult(doc: DiagramDoc, sizes: Sizes): LayoutResult {
  const laid = layOut(doc, sizes);
  return { doc: laid.doc, edges: laid.edges };
}

/* Where things are, read from the drawing as a move sees it. */

/** The middle of each person's column as drawn, in `nodes` order. */
function columnsOf(
  unit: KindUnit,
  boxes: ReadonlyMap<Id, Rect>
): { id: Id; x: number; box: Rect }[] {
  return unit.nodes.flatMap(n => {
    const box = boxes.get(n.id);
    return isPerson(n) && box ? [{ id: n.id, x: box.x + box.w / 2, box }] : [];
  });
}

/** The messages in time order, each with the row it is drawn at. */
function rowsOf(
  unit: KindUnit,
  lines: ReadonlyMap<Id, readonly Point[]>
): { id: Id; y: number }[] {
  return unit.edges.flatMap(e => {
    const first = lines.get(e.id)?.[0];
    return first ? [{ id: e.id, y: first.y }] : [];
  });
}

/** The person whose column is nearest the point: each column runs the
 *  whole height, so it is the nearest across. */
function columnAt(ctx: KindContext, at: Point): Id | undefined {
  return nearestTo(ctx.boxes, at, id => isPerson(ctx.node(id)));
}

/** The index in the whole document's list `list` that puts `id` at
 *  `index` among `order`, the unit's own in their new order. */
function placeIn(
  list: readonly { id: Id }[],
  order: readonly Id[],
  index: number
): number {
  const without = list.filter(x => x.id !== order[index]);
  const next = order[index + 1];
  const at = (id: Id) => without.findIndex(x => x.id === id);
  if (next !== undefined) return at(next);
  const before = order[index - 1];
  return before === undefined ? 0 : at(before) + 1;
}

/** The ops and selection that move `id` to `index` among `ids`. */
function reordered(
  list: readonly { id: Id }[],
  ids: readonly Id[],
  id: Id,
  index: number
): { ops: Op[]; select: Id[] } {
  const others = ids.filter(x => x !== id);
  const to = Math.max(0, Math.min(others.length, index));
  const order = [...others.slice(0, to), id, ...others.slice(to)];
  if (order.every((x, i) => x === ids[i])) return { ops: [], select: [id] };
  return {
    ops: [{ op: 'reorder', id, to: placeIn(list, order, to) }],
    select: [id],
  };
}

/* Commands. Each reads the unit alone, so they run the same in a test,
   on a server and in an editor. */

/** Arguments of `addPerson`. */
export interface AddPersonArgs {
  /** The node to add, as the tool bar or a drop gives it. */
  readonly node?: { readonly label?: string };
  /** Its column, from 0. Absent: after the selected person, else last. */
  readonly index?: number;
}

/** Adds a person at a column. */
const addPerson: KindCommand<AddPersonArgs> = {
  run(ctx, args) {
    const { unit } = ctx;
    const people = unit.nodes.map(n => n.id);
    const after = unit.selection.findLast(id => unit.node(id));
    const index = Math.max(
      0,
      Math.min(
        people.length,
        args?.index ??
          (after !== undefined ? people.indexOf(after) + 1 : people.length)
      )
    );
    const next = people[index];
    const at =
      next !== undefined
        ? ctx.doc.nodes.findIndex(n => n.id === next)
        : ctx.doc.nodes.length;
    const id = unit.newId('node');
    const label = args?.node?.label ?? `Person ${people.length + 1}`;
    return {
      ops: [
        {
          op: 'add',
          node: {
            id,
            label,
            shape: PARTICIPANT,
            ...(unit.region !== null ? { group: unit.region } : {}),
          },
          at,
        },
      ],
      select: [id],
    };
  },
};

/** Arguments of `sendMessage`. */
export interface SendMessageArgs {
  readonly from: Id;
  readonly to: Id;
  /** Its turn among the messages, from 0. Absent: last. */
  readonly index?: number;
  readonly label?: string;
}

/** Adds a message from one person to another at a turn. */
const sendMessage: KindCommand<SendMessageArgs> = {
  needs: ['connect'],
  run(ctx, args) {
    const { unit } = ctx;
    if (!unit.node(args.from) || !unit.node(args.to)) return { ops: [] };
    const messages = unit.edges.map(e => e.id);
    const index = Math.max(
      0,
      Math.min(messages.length, args.index ?? messages.length)
    );
    const next = messages[index];
    const at =
      next !== undefined
        ? ctx.doc.edges.findIndex(e => e.id === next)
        : ctx.doc.edges.length;
    const id = unit.newId('edge');
    return {
      ops: [
        {
          op: 'add',
          edge: {
            id,
            from: args.from,
            to: args.to,
            label: args.label ?? 'Message',
          },
          at,
        },
      ],
      select: [id],
    };
  },
};

/** Arguments of `reorderMessage` and `movePerson`. */
export interface MoveArgs {
  /** What moves. Absent: the first selected. */
  readonly id?: Id;
  /** Its new turn among the others, from 0. */
  readonly index?: number;
  /** Or how many turns to go, back or on. */
  readonly by?: number;
}

/** Moves a message to another turn. */
const reorderMessage: KindCommand<MoveArgs> = {
  needs: ['move'],
  run(ctx, args) {
    const { unit } = ctx;
    const ids = unit.edges.map(e => e.id);
    const id = args?.id ?? unit.selection.find(s => unit.edge(s));
    if (id === undefined || !ids.includes(id)) return { ops: [] };
    const index = args?.index ?? ids.indexOf(id) + (args?.by ?? 0);
    return reordered(ctx.doc.edges, ids, id, index);
  },
};

/** Moves a person to another column. */
const movePerson: KindCommand<MoveArgs> = {
  needs: ['move'],
  run(ctx, args) {
    const { unit } = ctx;
    const ids = unit.nodes.map(n => n.id);
    const id = args?.id ?? unit.selection.find(s => unit.node(s));
    if (id === undefined || !ids.includes(id)) return { ops: [] };
    const index = args?.index ?? ids.indexOf(id) + (args?.by ?? 0);
    return reordered(ctx.doc.nodes, ids, id, index);
  },
};

/** Makes the selected messages replies, or plain messages again. */
const setReply: KindCommand<{ readonly value: boolean }> = {
  run(ctx, args) {
    const { unit } = ctx;
    const ops: Op[] = [];
    for (const id of unit.selection) {
      const edge = unit.edge(id);
      if (!edge || isReply(edge) === args.value) continue;
      ops.push(
        args.value
          ? { op: 'update', id, set: { dash: true, toHead: 'open' } }
          : { op: 'update', id, unset: ['dash', 'toHead'] }
      );
    }
    return { ops };
  },
};

/** A message sent back: the same two people the other way, as a reply,
 *  straight after it. */
const replyTo: KindCommand<{ readonly id?: Id }> = {
  needs: ['connect'],
  run(ctx, args) {
    const { unit } = ctx;
    const id = args?.id ?? unit.selection.find(s => unit.edge(s));
    const edge = id === undefined ? undefined : unit.edge(id);
    if (!edge) return { ops: [] };
    const at = ctx.doc.edges.findIndex(e => e.id === edge.id) + 1;
    const reply = unit.newId('edge');
    return {
      ops: [
        {
          op: 'add',
          edge: {
            id: reply,
            from: edge.to,
            to: edge.from,
            label: 'Reply',
            dash: true,
            toHead: 'open',
          },
          at,
        },
      ],
      select: [reply],
    };
  },
};

/* Moves. */

/** A turn a message or a person dragged there lands in. */
interface Turn extends Gap {
  readonly index: number;
}

/** The turns among the other messages, as drawn at the press: a line
 *  across the columns above the first, between each two and below the
 *  last. */
function messageTurns(ctx: KindContext, moved: Id | undefined): Turn[] {
  const { start } = ctx;
  const unit = {
    ...ctx,
    ...start,
    nodes: start.doc.nodes,
    edges: start.doc.edges,
  };
  const columns = columnsOf(unit, start.boxes);
  const rows = rowsOf(unit, start.lines);
  if (columns.length === 0) return [];
  const left = Math.min(...columns.map(c => c.box.x));
  const right = Math.max(...columns.map(c => c.box.x + c.box.w));
  const here = rows.findIndex(r => r.id === moved);
  const others = rows.filter(r => r.id !== moved);
  const ys = others.map(r => r.y);
  const out: Turn[] = [];
  for (let i = 0; i <= others.length; i++) {
    const a = ys[i - 1];
    const b = ys[i];
    const y =
      a !== undefined && b !== undefined
        ? (a + b) / 2
        : a !== undefined
          ? a + ROW / 2
          : (b ?? HEAD + FIRST) - ROW / 2;
    const near = others[i - 1] ?? others[i];
    const name = near ? (unit.edge(near.id)?.label ?? '') : '';
    out.push({
      index: i,
      line: { from: { x: left, y }, to: { x: right, y } },
      here: i === here,
      word: fillWord(
        ctx.words[others[i - 1] ? 'messageAfter' : 'messageBefore'] ?? '',
        { name }
      ),
    });
  }
  return out;
}

/** The turns among the other people: a line down between each two
 *  columns, before the first and after the last. */
function personTurns(ctx: KindContext, moved: Id | undefined): Turn[] {
  const { start } = ctx;
  const unit = {
    ...ctx,
    ...start,
    nodes: start.doc.nodes,
    edges: start.doc.edges,
  };
  const all = columnsOf(unit, start.boxes);
  const here = all.findIndex(c => c.id === moved);
  const others = all.filter(c => c.id !== moved);
  if (others.length === 0) return [];
  const top = Math.min(...others.map(c => c.box.y));
  const bottom = Math.max(...others.map(c => c.box.y + c.box.h));
  const back = ctx.direction === 'RL';
  const out: Turn[] = [];
  for (let i = 0; i <= others.length; i++) {
    const a = others[i - 1];
    const b = others[i];
    const x =
      a && b
        ? (a.x + b.x) / 2
        : a
          ? a.box.x + (back ? -APART / 2 : a.box.w + APART / 2)
          : b
            ? b.box.x + (back ? b.box.w + APART / 2 : -APART / 2)
            : 0;
    const near = a ?? b;
    out.push({
      index: i,
      line: { from: { x, y: top }, to: { x, y: bottom } },
      here: i === here,
      word: fillWord(ctx.words[a ? 'personAfter' : 'personBefore'] ?? '', {
        name: near ? (unit.node(near.id)?.label ?? '') : '',
      }),
    });
  }
  return out;
}

/** What a line drawn from `from` does where the pointer is: a message to
 *  the person whose column is under it, at the turn under it. */
function sending(ctx: KindContext, from: Id, pointer: Pointer): Landing | null {
  const to = columnAt(ctx, pointer.at);
  const a = ctx.boxes.get(from);
  const b = to === undefined ? undefined : ctx.boxes.get(to);
  if (!a || !b || to === undefined) return null;
  const turns = rowsOf(ctx, ctx.lines).map(r => r.y);
  const { index, rule } = turnAt(turns, pointer.at.y, ROW / 2);
  const y = Math.max(HEAD + 12, rule);
  const ax = a.x + a.w / 2;
  const bx = b.x + b.w / 2;
  const self = from === to;
  return {
    run: { command: 'sendMessage', args: { from, to, index } },
    preview: self
      ? [
          { x: ax, y },
          { x: ax + LOOP.w, y },
          { x: ax + LOOP.w, y: y + LOOP.h },
          { x: ax, y: y + LOOP.h },
        ]
      : [
          { x: ax, y },
          { x: bx, y },
        ],
    into: to,
    word: self
      ? (ctx.words.toSelf ?? '')
      : fillWord(ctx.words.sends ?? '', {
          name: ctx.node(to)?.label ?? '',
        }),
  };
}

/** A message drawn from a person's line down the page, dragged to the
 *  column it goes to: what the connect tool does, from the line. */
const sendMove: Move = {
  grip: 'stem',
  needs: ['connect'],
  cursor: 'connect',
  oneAxis: false,
  of: (el, ctx) => isPerson(ctx.node(el.id)),
  land: (ctx, ids, pointer) =>
    ids[0] === undefined ? null : sending(ctx, ids[0], pointer),
};

/** A message dragged up or down to another turn, or moved by the up and
 *  down arrows. */
const messageMove = between<Turn>({
  of: (el, ctx) => ctx.edge(el.id) !== undefined && !ctx.locked(el.id),
  gaps: (ctx, ids) => messageTurns(ctx, ids[0]),
  apply: (turn, _ctx, ids) => ({
    command: 'reorderMessage',
    args: { id: ids[0], index: turn.index },
  }),
});

/** A person dragged to another column, or moved by the arrows. */
const personMove = between<Turn>({
  of: (el, ctx) => ctx.node(el.id) !== undefined && !ctx.locked(el.id),
  gaps: (ctx, ids) => personTurns(ctx, ids[0]),
  apply: (turn, _ctx, ids) => ({
    command: 'movePerson',
    args: { id: ids[0], index: turn.index },
  }),
});

/* The text: `chat:` and a title on the first line, then one message a
   line, `Ann -> Bo: words` for a message and `Ann --> Bo: words` for a
   reply. A person is named by the first message that names them, and
   their id is `p:<name>`; the nth message is `m:<n>`. Text that grows
   gives each thing the id it had. */

const LINE = /^(.+?)\s*(-->|->)\s*(.+?)\s*(?::\s*(.*))?$/;

function readChat(text: string, options: KindReadOptions): KindRead | null {
  const lines = text.split(/\r?\n/);
  if (options.streaming && !text.endsWith('\n')) lines.pop();
  const own = lines.map(l => l.trim()).filter(l => l !== '');
  if (!own[0]?.startsWith('chat:')) return null;
  const title = own[0].slice('chat:'.length).trim();
  const people: DiagramNode[] = [];
  const seen = new Set<string>();
  const person = (name: string): Id => {
    const id = `p:${name}`;
    if (!seen.has(id)) {
      seen.add(id);
      people.push({ id, label: name, shape: PARTICIPANT });
    }
    return id;
  };
  const edges: DiagramEdge[] = [];
  for (const line of own.slice(1)) {
    const m = LINE.exec(line);
    if (!m) continue;
    const from = person(m[1] as string);
    const to = person(m[3] as string);
    edges.push({
      id: `m:${edges.length + 1}`,
      from,
      to,
      label: (m[4] ?? '').trim(),
      ...(m[2] === '-->' ? { dash: true, toHead: 'open' as const } : {}),
    });
  }
  return {
    doc: {
      version: 1,
      kind: CHAT_KIND,
      ...(title ? { meta: { title } } : {}),
      nodes: people,
      edges,
    },
  };
}

function writeChat(doc: DiagramDoc): string {
  const name = new Map(doc.nodes.map(n => [n.id, n.label ?? n.id]));
  const clean = (s: string) =>
    s.replace(/\s+/g, ' ').replace(/->/g, '→').trim();
  const title = typeof doc.meta?.title === 'string' ? ` ${doc.meta.title}` : '';
  return [
    `chat:${title}`,
    ...doc.edges.flatMap(e => {
      const a = name.get(e.from);
      const b = name.get(e.to);
      if (a === undefined || b === undefined) return [];
      return [
        `${clean(a)} ${isReply(e) ? '-->' : '->'} ${clean(b)}: ${clean(e.label ?? '')}`,
      ];
    }),
    '',
  ].join('\n');
}

/** The conversation. */
export const chat: Kind = defineKind({
  name: CHAT_KIND,
  label: 'Conversation',
  words: {
    person: 'Person',
    addPerson: 'Add person',
    sendMessage: 'Send message',
    reorderMessage: 'Move message',
    movePerson: 'Move person',
    replyTo: 'Send a reply',
    setReply: 'Make reply',
    reply: 'Reply',
    earlier: 'Earlier',
    later: 'Later',
    messageBefore: 'Before {name}',
    messageAfter: 'After {name}',
    personBefore: 'Before {name}',
    personAfter: 'After {name}',
    sends: 'Sends to {name}',
    toSelf: 'Sends to themselves',
    fromPeople: 'A message goes from one person to another.',
    tells: '{count} messages between {people}.',
    keysHelp:
      'Conversation. Alt with the up and down arrows moves a message earlier or later, the arrows move what is selected.',
  },
  nodes: { person: { shape: PARTICIPANT, label: 'Person' } },
  shapes: [participant],
  layout: {
    run: async (doc, { sizes }) => layoutResult(doc, sizes),
    runNow: (doc, { sizes }) => layoutResult(doc, sizes),
  },
  editing: {
    byPosition: false,
    bends: false,
    moves: { message: messageMove, person: personMove, send: sendMove },
    // A person put down lands in the column turn nearest the pointer.
    add(ctx, node, pointer) {
      const all = personTurns(ctx, undefined);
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
          command: 'addPerson',
          args: { node, ...(best ? { index: best.index } : {}) },
        },
        ...(best ? { line: best.line, word: best.word ?? '' } : {}),
      };
    },
    // A line drawn from a person is a message to the column under the
    // pointer, at the turn under it.
    connect: sending,
    connectsFrom: (ctx, id) => isPerson(ctx.node(id)),
    order: doc => [...doc.nodes.map(n => n.id), ...doc.edges.map(e => e.id)],
  },
  commands: {
    addPerson,
    sendMessage,
    reorderMessage,
    movePerson,
    setReply,
    replyTo,
  } satisfies KindCommands,
  keys: {
    'Alt+ArrowUp': { command: 'reorderMessage', args: { by: -1 } },
    'Alt+ArrowDown': { command: 'reorderMessage', args: { by: 1 } },
    'Alt+R': 'replyTo',
  },
  menu: [{ command: 'replyTo' }, { command: 'addPerson' }],
  panel: [
    {
      field: 'reply',
      type: 'switch',
      read: (element, unit) => {
        const edge = unit.edge(element.id);
        return edge ? isReply(edge) : undefined;
      },
      command: 'setReply',
    },
  ],
  // A plus under the end of a selected message sends a reply, and an
  // arrow up and an arrow down, one over the other just before its start,
  // move it a turn earlier or later, where there is a turn to go to.
  handles(ctx, thing) {
    const edge = ctx.edge(thing.id);
    const start = thing.points?.[0];
    const end = thing.points?.at(-1);
    if (!edge || !start || !end || !thing.selected) return [];
    const turn = ctx.edges.findIndex(e => e.id === edge.id);
    const reorder = (by: number) => ({
      command: 'reorderMessage',
      args: { id: edge.id, by },
    });
    return [
      {
        name: 'replyTo',
        at: end,
        offset: { x: 0, y: 24 },
        run: { command: 'replyTo', args: { id: edge.id } },
      },
      ...(turn > 0
        ? [
            {
              name: 'earlier',
              at: start,
              offset: { x: -24, y: -13 },
              glyph: 'up' as const,
              run: reorder(-1),
            },
          ]
        : []),
      ...(turn < ctx.edges.length - 1
        ? [
            {
              name: 'later',
              at: start,
              offset: { x: -24, y: 13 },
              glyph: 'down' as const,
              run: reorder(1),
            },
          ]
        : []),
    ];
  },
  describe(doc, words) {
    if (doc.edges.length === 0) return [];
    const people = doc.nodes.map(n => n.label ?? n.id);
    return [
      fillWord(words.tells ?? '', {
        count: doc.edges.length,
        people:
          people.length > 1
            ? `${people.slice(0, -1).join(', ')} and ${people.at(-1)}`
            : (people[0] ?? ''),
      }),
    ];
  },
  rules: {
    joined: {
      check: doc => {
        const people = new Set(doc.nodes.map(n => n.id));
        return doc.edges.flatMap((e, i) =>
          people.has(e.from) && people.has(e.to)
            ? []
            : [
                {
                  path: `edges[${i}]`,
                  code: 'custom:message-not-joined',
                  message: 'Every message goes from one person to another.',
                },
              ]
        );
      },
    },
  },
  read: readChat,
  write: writeChat,
});

/** The conversation the page opens with. */
export const SAMPLE_CHAT = `chat: Booking a table
Guest -> Host: A table for two tonight?
Host -> Kitchen: Can we seat two at eight?
Kitchen --> Host: Yes, table six
Host --> Guest: Eight o'clock, table six
Guest -> Guest: Add it to my calendar
`;
