import { describe, expect, it } from 'vitest';

import type { DiagramDoc, Id } from '../model/types';
import {
  addChild,
  addConnectedNode,
  addNode,
  addRow,
  addSibling,
  bringToFront,
  collectElements,
  connect,
  connectSelected,
  deleteElements,
  duplicate,
  frameSelection,
  group,
  moveBy,
  moveSibling,
  paste,
  patch,
  relabel,
  relabelGroup,
  reorderByOne,
  reorderElement,
  resize,
  resizeBy,
  rotate,
  sendToBack,
  setFrame,
  setGroup,
  setLabelAt,
  setLocked,
  setRow,
  setStack,
  setWaypoints,
  styleSelection,
  ungroup,
} from './index';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';
import type { Command, CommandContext } from './types';

/* A locked frame `plan` holding `a`, a frame `inner` with `b` and a line
   between them; a free node `d` beside it; a locked mind map region; a
   locked sequence region; a board whose first column is locked. */
const LOCKED: DiagramDoc = doc({
  groups: [
    { id: 'plan', label: 'Plan', locked: true },
    { id: 'inner', label: 'Inner', group: 'plan' },
    {
      id: 'map',
      label: 'Map',
      frame: false,
      layout: { name: 'radial' },
      x: 600,
      y: 0,
      w: 200,
      h: 200,
      locked: true,
    },
    {
      id: 'talk',
      frame: false,
      layout: { name: 'sequence' },
      x: 0,
      y: 600,
      w: 400,
      h: 200,
      locked: true,
    },
    { id: 'board', frame: false, layout: { name: 'stack', axis: 'across' } },
    { id: 'todo', label: 'To do', group: 'board', layout: { name: 'stack' } },
    { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
  ],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 50, group: 'plan' },
    { id: 'b', label: 'B', x: 0, y: 100, w: 100, h: 50, group: 'inner' },
    { id: 'a2', label: 'A2', x: 200, y: 0, w: 100, h: 50, group: 'plan' },
    { id: 'd', label: 'D', x: 400, y: 0, w: 100, h: 50 },
    { id: 'root', label: 'Root', group: 'map' },
    { id: 'one', label: 'One', group: 'map' },
    { id: 'two', label: 'Two', group: 'map' },
    { id: 'p', label: 'P', shape: 'lifeline', group: 'talk' },
    { id: 'q', label: 'Q', shape: 'lifeline', group: 'talk' },
    { id: 'c1', label: 'Card 1', group: 'todo' },
    { id: 'c2', label: 'Card 2', group: 'todo' },
    { id: 'c3', label: 'Card 3', group: 'done' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 50, y: 75 }] },
    { id: 'ad', from: 'a', to: 'd' },
    { id: 'r1', from: 'root', to: 'one' },
    { id: 'r2', from: 'root', to: 'two' },
    { id: 'pq', from: 'p', to: 'q', variant: 'message' },
  ],
});

/* The same with no group locked. */
const OPEN: DiagramDoc = {
  ...LOCKED,
  groups: (LOCKED.groups ?? []).map(({ locked: _, ...g }) => g),
};

/* With the first column locked. */
const TODO_LOCKED: DiagramDoc = {
  ...OPEN,
  groups: (OPEN.groups ?? []).map(g =>
    g.id === 'todo' ? { ...g, locked: true } : g
  ),
};

/* With the whole board locked. */
const BOARD_LOCKED: DiagramDoc = {
  ...OPEN,
  groups: (OPEN.groups ?? []).map(g =>
    g.id === 'board' ? { ...g, locked: true } : g
  ),
};

interface Case {
  name: string;
  command: Command<never>;
  args: unknown;
  selection?: Id[];
  locked?: DiagramDoc;
}

const run = (
  d: DiagramDoc,
  c: Case,
  more: Partial<Omit<CommandContext, 'doc'>> = {}
) =>
  c.command(
    contextFor(d, { selection: c.selection ?? [], ...more }),
    c.args as never
  ).ops;

/* Each is refused on a locked document and does something on an open one. */
const CASES: Case[] = [
  // What a locked node refuses, refused for a member in the same way.
  {
    name: 'moving a member',
    command: moveBy as Command<never>,
    args: { ids: ['a'], by: { x: 10, y: 0 } },
  },
  {
    name: 'moving a frame inside',
    command: moveBy as Command<never>,
    args: { ids: ['inner'], by: { x: 10, y: 0 } },
  },
  {
    name: 'resizing a member',
    command: resize as Command<never>,
    args: { id: 'a', box: { x: 0, y: 0, w: 140, h: 60 } },
  },
  {
    name: 'resizing by key',
    command: resizeBy as Command<never>,
    args: { ids: ['a'], by: { x: 10, y: 0 } },
  },
  {
    name: 'turning a member',
    command: rotate as Command<never>,
    args: { ids: ['a'], angle: 30 },
  },
  {
    name: 'deleting a member',
    command: deleteElements as Command<never>,
    args: { ids: ['b'] },
  },
  {
    name: 'restyling a member',
    command: styleSelection as Command<never>,
    args: { ids: ['a'], style: { color: 'rose' } },
  },
  {
    name: 'ungrouping a frame inside',
    command: ungroup as Command<never>,
    args: { ids: ['inner'] },
  },
  {
    name: 'turning a frame inside into a group',
    command: setFrame as Command<never>,
    args: { ids: ['inner'], frame: false },
  },
  {
    name: 'stacking a frame inside',
    command: setStack as Command<never>,
    args: { ids: ['inner'], axis: 'down' },
  },
  {
    name: 'a line from a member',
    command: connect as Command<never>,
    args: { from: 'a', to: 'd' },
  },
  {
    name: 'Alt+C from a member',
    command: connectSelected as Command<never>,
    args: {},
    selection: ['d', 'a'],
  },
  {
    name: 'a connected node from a member',
    command: addConnectedNode as Command<never>,
    args: { id: 'a', side: 'right' },
  },
  // Adding to it.
  {
    name: 'a shape placed in it',
    command: addNode as Command<never>,
    args: { node: { label: 'New', group: 'plan' }, at: { x: 10, y: 10 } },
  },
  {
    name: 'a shape placed in a frame inside it',
    command: addNode as Command<never>,
    args: { node: { label: 'New', group: 'inner' }, at: { x: 10, y: 10 } },
  },
  {
    name: 'Tab on a topic',
    command: addChild as Command<never>,
    args: { id: 'one' },
  },
  {
    name: 'Enter on a topic',
    command: addSibling as Command<never>,
    args: { id: 'one' },
  },
  {
    name: 'a new lifeline',
    command: addNode as Command<never>,
    args: { node: { label: 'R', shape: 'lifeline', group: 'talk' } },
  },
  {
    name: 'a card added to a locked column',
    command: addNode as Command<never>,
    args: { node: { label: 'New', group: 'todo' } },
    locked: TODO_LOCKED,
  },
  {
    name: 'a group made inside it',
    command: group as Command<never>,
    args: { ids: ['a', 'a2'] },
  },
  {
    name: 'a frame made inside it',
    command: frameSelection as Command<never>,
    args: { ids: ['a'] },
  },
  {
    name: 'a column added to a locked board',
    command: frameSelection as Command<never>,
    args: { ids: ['todo'] },
    locked: BOARD_LOCKED,
  },
  // Dragging in and out.
  {
    name: 'dragging a node into it',
    command: setGroup as Command<never>,
    args: { ids: ['d'], group: 'plan' },
  },
  {
    name: 'dragging a member out',
    command: setGroup as Command<never>,
    args: { ids: ['a'], group: null },
  },
  {
    name: 'a card dropped into a locked column',
    command: setGroup as Command<never>,
    args: { ids: ['c3'], group: 'todo', index: 0 },
    locked: TODO_LOCKED,
  },
  {
    name: 'a card dragged out of a locked column',
    command: setGroup as Command<never>,
    args: { ids: ['c1'], group: 'done' },
    locked: TODO_LOCKED,
  },
  // Reordering its members.
  {
    name: 'a card moved a turn',
    command: setGroup as Command<never>,
    args: { ids: ['c2'], group: 'todo', index: 0 },
    locked: TODO_LOCKED,
  },
  {
    name: 'a member stepped in the list',
    command: reorderByOne as Command<never>,
    args: { id: 'a', dir: 'up' },
  },
  {
    name: 'a member dragged in the list',
    command: reorderElement as Command<never>,
    args: { id: 'a', over: 'a2' },
  },
  {
    name: 'a member brought to the front',
    command: bringToFront as Command<never>,
    args: { ids: ['a'] },
  },
  {
    name: 'a member sent to the back',
    command: sendToBack as Command<never>,
    args: { ids: ['a2'] },
  },
  {
    name: 'a topic moved among its siblings',
    command: moveSibling as Command<never>,
    args: { id: 'one', dir: 'after' },
  },
  // A line a locked region draws is locked with it.
  {
    name: 'deleting a branch',
    command: deleteElements as Command<never>,
    args: { ids: ['r1'] },
  },
  {
    name: 'restyling a message',
    command: styleSelection as Command<never>,
    args: { ids: ['pq'], style: { color: 'rose' } },
  },
];

describe('a lock on a group', () => {
  for (const c of CASES)
    it(`refuses ${c.name}, and allows it once unlocked`, () => {
      expect(run(c.locked ?? LOCKED, c)).toEqual([]);
      expect(run(OPEN, c).length).toBeGreaterThan(0);
      // Ops and a program's own edits are free.
      expect(
        run(c.locked ?? LOCKED, c, { ignorePolicy: true }).length
      ).toBeGreaterThan(0);
    });

  it('leaves a line between two members as a line between two locked nodes', () => {
    // Its bends may still be set and taken off, and it may be deleted.
    const bends = pure(LOCKED, setWaypoints, { id: 'ab', waypoints: [] });
    expect(bends.ops.length).toBeGreaterThan(0);
    const both = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50, locked: true },
        { id: 'b', x: 0, y: 100, w: 100, h: 50, locked: true },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 50, y: 75 }] }],
    });
    expect(pure(both, setWaypoints, { id: 'ab', waypoints: [] }).ops).toEqual(
      bends.ops
    );
    expect(
      pure(LOCKED, deleteElements, { ids: ['ab'] }).doc.edges.map(e => e.id)
    ).not.toContain('ab');
    expect(
      pure(LOCKED, setLabelAt, { id: 'ad', at: 0.5 }).ops.length
    ).toBeGreaterThan(0);
  });

  it('keeps the group and everything in it when the group is deleted', () => {
    const r = pure(LOCKED, deleteElements, { ids: ['plan'] });
    expect(r.ops).toEqual([]);
  });

  it('pastes a copy of a member outside the group', () => {
    const elements = collectElements(LOCKED, ['b']);
    const r = pure(LOCKED, paste, { elements });
    const copy = r.doc.nodes.at(-1);
    expect(copy?.label).toBe('B');
    expect(copy?.group).toBeUndefined();
    const dup = pure(LOCKED, duplicate, { ids: ['a'] });
    expect(dup.doc.nodes.at(-1)?.group).toBeUndefined();
    // Unlocked, the copy lands in its group as before.
    expect(pure(OPEN, paste, { elements }).doc.nodes.at(-1)?.group).toBe(
      'inner'
    );
    // Under a locked frame inside an open one, it lands in the open one.
    const nested: DiagramDoc = {
      ...OPEN,
      groups: [
        { id: 'room' },
        ...(OPEN.groups ?? []).map(g =>
          g.id === 'plan' ? { ...g, group: 'room', locked: true } : g
        ),
      ],
    };
    expect(pure(nested, paste, { elements }).doc.nodes.at(-1)?.group).toBe(
      'room'
    );
  });

  it("lets a member's own lock be set and kept", () => {
    const set = undoable(LOCKED, setLocked, { ids: ['a'] });
    expect(set.doc.nodes.find(n => n.id === 'a')?.locked).toBe(true);
    // Unlocking the group leaves locked only what says so itself.
    const open = undoable(set.doc, setLocked, { ids: ['plan'], locked: false });
    expect(open.doc.nodes.find(n => n.id === 'a')?.locked).toBe(true);
    expect(
      pure(open.doc, moveBy, { ids: ['a'], by: { x: 5, y: 0 } }).ops
    ).toEqual([]);
    expect(
      pure(open.doc, moveBy, { ids: ['a2'], by: { x: 5, y: 0 } }).ops.length
    ).toBeGreaterThan(0);
  });

  it('allows paint order, locking and selecting for a locked node of its own', () => {
    const own = doc({
      nodes: [
        { id: 'x', x: 0, y: 0, w: 100, h: 50, locked: true },
        { id: 'y', x: 50, y: 0, w: 100, h: 50 },
      ],
    });
    expect(pure(own, bringToFront, { ids: ['x'] }).ops.length).toBeGreaterThan(
      0
    );
    expect(
      pure(own, reorderByOne, { id: 'x', dir: 'up' }).ops.length
    ).toBeGreaterThan(0);
  });
});

describe('the words of a locked element', () => {
  const rows = doc({
    groups: [{ id: 'g', label: 'G', locked: true }],
    nodes: [
      { id: 'own', label: 'Own', locked: true, compartments: [['x']] },
      { id: 'in', label: 'In', group: 'g', compartments: [['y']] },
      { id: 'free', label: 'Free', compartments: [['z']] },
    ],
  });
  const text: [string, Command<never>, (id: string) => unknown][] = [
    ['relabel', relabel as Command<never>, id => ({ id, label: 'New' })],
    [
      'setRow',
      setRow as Command<never>,
      id => ({ id, compartment: 0, row: 0, text: 'New' }),
    ],
    [
      'addRow',
      addRow as Command<never>,
      id => ({ id, compartment: 0, row: 0, text: 'New' }),
    ],
    [
      'patch label',
      patch as Command<never>,
      id => ({ id, set: { label: 'New' } }),
    ],
    [
      'patch name',
      patch as Command<never>,
      id => ({ id, set: { name: 'New' } }),
    ],
    [
      'patch link',
      patch as Command<never>,
      id => ({ id, set: { link: 'https://example.com' } }),
    ],
  ];
  for (const [name, command, args] of text)
    it(`refuses ${name} on an element locked by itself or through its group`, () => {
      const ops = (id: string) =>
        command(contextFor(rows, {}), args(id) as never).ops;
      expect(ops('own')).toEqual([]);
      expect(ops('in')).toEqual([]);
      expect(ops('free').length).toBeGreaterThan(0);
    });

  it('refuses renaming a locked frame and one inside it', () => {
    const d = doc({
      groups: [
        { id: 'g', label: 'G', locked: true },
        { id: 'h', label: 'H', group: 'g' },
        { id: 'k', label: 'K' },
      ],
    });
    const ops = (id: string) =>
      relabelGroup(contextFor(d, {}), { id, label: 'New' }).ops;
    expect(ops('g')).toEqual([]);
    expect(ops('h')).toEqual([]);
    expect(ops('k').length).toBeGreaterThan(0);
  });

  it('still sets the lock itself and other fields through patch', () => {
    expect(
      pure(rows, patch, { id: 'in', set: { locked: true } }).ops.length
    ).toBe(1);
    expect(
      pure(rows, patch, { id: 'in', set: { label: 'X', hidden: true } }).ops
    ).toEqual([{ op: 'update', id: 'in', set: { hidden: true } }]);
  });
});
