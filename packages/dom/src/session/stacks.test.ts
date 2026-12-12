// @vitest-environment happy-dom
import type { DiagramDoc, Rect } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { TEXT_TOOL } from './gestures/text';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();

/** A board: a group that is not drawn stacking two columns across, each
 *  a frame stacking its cards down. No member has a place. */
const BOARD: DiagramDoc = {
  version: 1,
  groups: [
    {
      id: 'board',
      frame: false,
      layout: { name: 'stack', axis: 'across', gap: 32 },
    },
    { id: 'todo', label: 'To do', group: 'board', layout: { name: 'stack' } },
    { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
  ],
  nodes: [
    { id: 'a', label: 'Write the brief', w: 240, group: 'todo' },
    { id: 'b', label: 'Draw the columns', w: 240, group: 'todo' },
    { id: 'c', label: 'Ship it', w: 240, group: 'todo' },
    { id: 'd', label: 'Set up the repository', w: 240, group: 'done' },
  ],
  edges: [],
};

function box(editor: EditorSession, id: string): Rect {
  const g = editor.getGeometry();
  const b = g?.nodes.find(n => n.id === id) ?? g?.groups.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

function placed(store: DiagramStore): string[] {
  return store
    .getState()
    .doc.nodes.filter(n => n.x !== undefined || n.y !== undefined)
    .map(n => n.id);
}

/** Types `text` into the one selected node's field and commits it. */
function retype(editor: EditorSession, text: string): void {
  sessions.key('Enter');
  editor.field({ type: 'input', value: text });
  editor.field({
    type: 'key',
    key: 'Enter',
    shift: false,
    alt: false,
    mod: false,
    composing: false,
  });
  sessions.runFrames();
}

describe('a document of stacks', () => {
  it('draws its stacks as columns and writes no places', async () => {
    const { store, editor } = await sessions.open(BOARD);
    expect(placed(store)).toEqual([]);
    expect(store.getState().canUndo).toBe(false);
    const a = box(editor, 'a');
    const b = box(editor, 'b');
    const d = box(editor, 'd');
    expect(b.x).toBe(a.x);
    expect(b.y).toBe(a.y + a.h + 16);
    expect(d.y).toBe(a.y);
    expect(d.x).toBeGreaterThan(a.x + a.w);
  });

  it('ignores the places a member was given', async () => {
    const doc: DiagramDoc = {
      ...BOARD,
      nodes: BOARD.nodes.map(n =>
        n.id === 'b' ? { ...n, x: 900, y: 900 } : n
      ),
    };
    const { store, editor } = await sessions.open(doc);
    expect(box(editor, 'b').y).toBe(
      box(editor, 'a').y + box(editor, 'a').h + 16
    );
    expect(store.getState().canUndo).toBe(false);
  });

  it('moves the cards below one whose text grows, as one undo step', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const was = { a: box(editor, 'a'), b: box(editor, 'b') };
    store.select(['a']);
    retype(
      editor,
      'Write the brief, read it again, send it to everyone who asked for it, and then wait a day for what they say back'
    );
    await vi.waitFor(() => expect(box(editor, 'a').h).toBeGreaterThan(was.a.h));
    const grew = box(editor, 'a').h - was.a.h;
    expect(box(editor, 'b').y).toBe(was.b.y + grew);
    expect(placed(store)).toEqual([]);
    expect(store.undo()).toBe(true);
    await vi.waitFor(() => expect(box(editor, 'b').y).toBe(was.b.y));
    expect(store.getState().canUndo).toBe(false);
    expect(store.redo()).toBe(true);
    await vi.waitFor(() => expect(box(editor, 'b').y).toBe(was.b.y + grew));
    expect(placed(store)).toEqual([]);
  });

  it('gives a stack and its members no resize handles', async () => {
    const { store, editor } = await sessions.open(BOARD);
    store.select(['a']);
    sessions.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    store.select(['todo']);
    sessions.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
  });
});

const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const order = (store: DiagramStore) =>
  store.getState().doc.nodes.map(n => `${n.id}:${n.group ?? ''}`);
const groupOrder = (store: DiagramStore) =>
  (store.getState().doc.groups ?? []).map(g => g.id);

describe('dragging in a stack', () => {
  it('gives a card another turn in its column, drawing a ghost, the column and the gap', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const a = box(editor, 'a');
    const c = box(editor, 'c');
    const to = { x: c.x + c.w / 2, y: c.y + c.h - 4 };
    sessions.drag(editor, middle(a), to, { release: false });
    const o = editor.getOverlay();
    expect(o.ghost?.box.y).toBeCloseTo(a.y + to.y - (a.y + a.h / 2));
    expect(o.drop?.id).toBe('todo');
    expect(o.insert?.from.y).toBe(c.y + c.h + 8);
    expect(o.guides).toEqual([]);
    // Nothing changes while dragging.
    expect(order(store)).toEqual(['a:todo', 'b:todo', 'c:todo', 'd:done']);
    sessions.pointer(editor, window, 'pointerup', to);
    sessions.runFrames();
    expect(order(store)).toEqual(['b:todo', 'c:todo', 'a:todo', 'd:done']);
    expect(placed(store)).toEqual([]);
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(box(editor, 'b').y).toBe(a.y);
    });
    expect(box(editor, 'a').y).toBeGreaterThan(box(editor, 'c').y);
    expect(store.undo()).toBe(true);
    expect(order(store)).toEqual(['a:todo', 'b:todo', 'c:todo', 'd:done']);
    expect(store.getState().canUndo).toBe(false);
  });

  it('moves a card into another column at the gap under the pointer', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const d = box(editor, 'd');
    sessions.drag(editor, middle(box(editor, 'b')), {
      x: d.x + 20,
      y: d.y + 2,
    });
    expect(order(store)).toEqual(['a:todo', 'c:todo', 'b:done', 'd:done']);
    expect(placed(store)).toEqual([]);
  });

  it('lands a copy of a card at the gap with Alt held, the card staying', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const c = box(editor, 'c');
    sessions.drag(
      editor,
      middle(box(editor, 'a')),
      { x: c.x + c.w / 2, y: c.y + c.h - 4 },
      { init: { altKey: true } }
    );
    const copy = store.getState().selection[0] as string;
    expect(order(store)).toEqual([
      'a:todo',
      'b:todo',
      'c:todo',
      `${copy}:todo`,
      'd:done',
    ]);
    expect(placed(store)).toEqual([]);
    expect(store.undo()).toBe(true);
    expect(order(store)).toEqual(['a:todo', 'b:todo', 'c:todo', 'd:done']);
  });

  it('takes several selected cards together, in document order', async () => {
    const { store, editor } = await sessions.open(BOARD);
    store.select(['c', 'a']);
    const d = box(editor, 'd');
    sessions.drag(editor, middle(box(editor, 'c')), {
      x: d.x + 20,
      y: d.y + d.h - 2,
    });
    expect(order(store)).toEqual(['b:todo', 'd:done', 'a:done', 'c:done']);
  });

  it('gives a column another turn among the columns, mirrored right to left', async () => {
    for (const direction of ['LR', 'RL'] as const) {
      const { store, editor } = await sessions.open({ ...BOARD, direction });
      const todo = box(editor, 'todo');
      const done = box(editor, 'done');
      // Past the far side of Done, in reading order.
      const past = direction === 'RL' ? done.x + 10 : done.x + done.w - 10;
      sessions.drag(
        editor,
        { x: todo.x + 2, y: todo.y + 2 },
        {
          x: past,
          y: done.y + 10,
        }
      );
      expect(groupOrder(store)).toEqual(['board', 'done', 'todo']);
      const o = groupOrder(store);
      expect(o).toHaveLength(3);
      await vi.waitFor(() =>
        direction === 'RL'
          ? expect(box(editor, 'todo').x).toBeLessThan(box(editor, 'done').x)
          : expect(box(editor, 'todo').x).toBeGreaterThan(box(editor, 'done').x)
      );
    }
  });

  it('lands a card dropped in the empty space under a short column at its end', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const c = box(editor, 'c');
    const d = box(editor, 'd');
    // Under Done's one card, level with To do's last, inside the board.
    sessions.drag(editor, middle(box(editor, 'a')), {
      x: d.x + d.w / 2,
      y: c.y + c.h / 2,
    });
    expect(order(store)).toEqual(['b:todo', 'c:todo', 'd:done', 'a:done']);
    expect(placed(store)).toEqual([]);
  });

  it('never drops an event of a timeline into the stack round its title', async () => {
    const timeline: DiagramDoc = {
      version: 1,
      groups: [
        { id: 'timeline', frame: false, layout: { name: 'stack' } },
        {
          id: 'board',
          group: 'timeline',
          frame: false,
          layout: { name: 'stack', axis: 'across', gap: 32 },
        },
        { id: 'p0', label: '1991', group: 'board', layout: { name: 'stack' } },
        { id: 'p1', label: '1995', group: 'board', layout: { name: 'stack' } },
      ],
      nodes: [
        { id: 'title', label: 'The web', shape: 'text', group: 'timeline' },
        { id: 'e0', label: 'The first site', w: 160, group: 'p0' },
        { id: 'e1', label: 'Mosaic', w: 160, group: 'p0' },
        { id: 'e2', label: 'The second site', w: 160, group: 'p0' },
        { id: 'e3', label: 'JavaScript', w: 160, group: 'p1' },
      ],
      edges: [],
    };
    const { store, editor } = await sessions.open(timeline);
    const e3 = box(editor, 'e3');
    // Just under the last event of the short period: it joins that
    // period, last.
    sessions.drag(editor, middle(box(editor, 'e0')), {
      x: e3.x + e3.w / 2,
      y: e3.y + e3.h + 12,
    });
    expect(order(store)).toEqual([
      'title:timeline',
      'e1:p0',
      'e2:p0',
      'e3:p1',
      'e0:p1',
    ]);
    expect(store.undo()).toBe(true);
    // In the gap between the title and the board: nothing changes.
    const title = box(editor, 'title');
    const board = box(editor, 'p0');
    sessions.drag(editor, middle(box(editor, 'e1')), {
      x: title.x + 4,
      y: (title.y + title.h + board.y) / 2,
    });
    expect(order(store)).toEqual([
      'title:timeline',
      'e0:p0',
      'e1:p0',
      'e2:p0',
      'e3:p1',
    ]);
  });

  /** A timeline in two sections, each a frame drawn as a header alone
   *  stacking its periods across: Beta (March with two events, May with
   *  one) and Launch (July with three, October with one), so Beta ends
   *  above Launch. */
  const sectioned = (direction?: 'RL'): DiagramDoc => ({
    version: 1,
    ...(direction ? { direction } : {}),
    groups: [
      { id: 'timeline', frame: false, layout: { name: 'stack' } },
      {
        id: 'board',
        group: 'timeline',
        frame: false,
        layout: { name: 'stack', axis: 'across', gap: 32 },
      },
      ...['Beta', 'Launch'].map((label, i) => ({
        id: `s${i}`,
        group: 'board',
        label,
        style: { header: true },
        layout: { name: 'stack' as const, axis: 'across' as const },
      })),
      ...['March', 'May', 'July', 'October'].map((label, i) => ({
        id: `p${i}`,
        group: i < 2 ? 's0' : 's1',
        label,
        style: { header: true, rail: 'dashed' as const },
        layout: { name: 'stack' as const },
      })),
    ],
    nodes: [
      { id: 'title', label: 'Releases', shape: 'text', group: 'timeline' },
      ...[
        ['Private beta', 'p0'],
        ['First ten teams', 'p0'],
        ['Public beta', 'p1'],
        ['Version 1.0', 'p2'],
        ['Pricing page', 'p2'],
        ['Status page', 'p2'],
        ['Version 1.1', 'p3'],
      ].map(([label, group], i) => ({
        id: `e${i}`,
        label: label as string,
        w: 160,
        group: group as string,
      })),
    ],
    edges: [],
  });
  const before = [
    'title:timeline',
    'e0:p0',
    'e1:p0',
    'e2:p1',
    'e3:p2',
    'e4:p2',
    'e5:p2',
    'e6:p3',
  ];

  it('lands an event let go under a short period of a section at its end, down to the row of periods, mirrored right to left', async () => {
    for (const direction of [undefined, 'RL'] as const) {
      const { store, editor } = await sessions.open(sectioned(direction));
      const may = box(editor, 'p1');
      const beta = box(editor, 's0');
      const launch = box(editor, 's1');
      // Below Beta's own box, which ends with March, but inside the row
      // of periods, which ends with July.
      expect(launch.y + launch.h).toBeGreaterThan(beta.y + beta.h + 16);
      sessions.drag(editor, middle(box(editor, 'e6')), {
        x: may.x + may.w / 2,
        y: (beta.y + beta.h + launch.y + launch.h) / 2,
      });
      expect(order(store)).toEqual([
        'title:timeline',
        'e0:p0',
        'e1:p0',
        'e2:p1',
        'e6:p1',
        'e3:p2',
        'e4:p2',
        'e5:p2',
      ]);
      expect(store.undo()).toBe(true);
      expect(order(store)).toEqual(before);
    }
  });

  it('still lands nothing between two periods of a section', async () => {
    const { store, editor } = await sessions.open(sectioned());
    const march = box(editor, 'p0');
    const may = box(editor, 'p1');
    // In the gap between March and May, below both: a period reaches
    // down, never across.
    sessions.drag(editor, middle(box(editor, 'e6')), {
      x: (march.x + march.w + may.x) / 2,
      y: march.y + march.h + 8,
    });
    expect(order(store)).toEqual(before);
  });

  it('lands a task of a journey let go in the empty space of a short stage at its end', async () => {
    const journey: DiagramDoc = {
      version: 1,
      groups: [
        { id: 'journey', frame: false, layout: { name: 'stack' } },
        {
          id: 'board',
          group: 'journey',
          frame: false,
          layout: { name: 'stack', axis: 'across', gap: 32 },
        },
        ...['Morning', 'Work'].map((label, i) => ({
          id: `s${i}`,
          group: 'board',
          label,
          style: { header: true },
          layout: { name: 'stack' as const, axis: 'across' as const },
        })),
      ],
      nodes: [
        { id: 'title', label: 'Day', shape: 'text', group: 'journey' },
        { id: 't0', label: 'Wake', shape: 'rect', w: 120, group: 's0' },
        { id: 't1', label: 'Code', shape: 'rect', w: 120, group: 's1' },
        { id: 't2', label: 'Review', shape: 'rect', w: 120, group: 's1' },
      ],
      edges: [],
    };
    const { store, editor } = await sessions.open(journey);
    const wake = box(editor, 't0');
    const morning = box(editor, 's0');
    // Past Morning's one task, inside the stage.
    sessions.drag(editor, middle(box(editor, 't2')), {
      x: (wake.x + wake.w + morning.x + morning.w) / 2,
      y: wake.y + wake.h / 2,
    });
    expect(order(store)).toEqual(['title:journey', 't0:s0', 't2:s0', 't1:s1']);
  });

  it('places a card dropped out of every stack where it was let go', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const a = box(editor, 'a');
    const to = { x: a.x + a.w / 2, y: 900 };
    sessions.drag(editor, middle(a), to);
    const n = store.getState().doc.nodes.find(x => x.id === 'a');
    expect(n?.group).toBeUndefined();
    expect(n?.x).toBe(Math.round(a.x));
    expect(n?.y).toBe(Math.round(a.y + to.y - (a.y + a.h / 2)));
  });

  it('takes a column out as a free column that moves, nudges and goes back', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const todo = box(editor, 'todo');
    // Out of the board onto open canvas: a free column, still stacking.
    sessions.drag(
      editor,
      { x: todo.x + 2, y: todo.y + 2 },
      { x: todo.x + 2, y: 900 }
    );
    const out = () => store.getState().doc.groups?.find(g => g.id === 'todo');
    expect(out()).toMatchObject({
      x: Math.round(todo.x),
      y: Math.round(todo.y + 900 - (todo.y + 2)),
      w: Math.round(todo.w),
      layout: { name: 'stack' },
    });
    expect(out()?.group).toBeUndefined();
    await vi.waitFor(() => expect(box(editor, 'todo').y).toBe(out()?.y));
    // Dragged by its title: its corner moves, its cards follow as drawn.
    const at = box(editor, 'todo');
    const a = box(editor, 'a');
    sessions.drag(
      editor,
      { x: at.x + 2, y: at.y + 2 },
      { x: at.x + 102, y: at.y + 52 }
    );
    expect(out()).toMatchObject({ x: at.x + 100, y: at.y + 50 });
    expect(placed(store)).toEqual([]);
    expect(box(editor, 'todo')).toMatchObject({ x: at.x + 100, y: at.y + 50 });
    expect(box(editor, 'a')).toMatchObject({ x: a.x + 100, y: a.y + 50 });
    // Nudged with an arrow key.
    sessions.key('ArrowRight');
    sessions.runFrames();
    expect(out()?.x).toBe(at.x + 101);
    expect(box(editor, 'a').x).toBe(a.x + 101);
    // Back onto the board, after Done: it joins at that turn, unplaced.
    const done = box(editor, 'done');
    const now = box(editor, 'todo');
    sessions.drag(
      editor,
      { x: now.x + 2, y: now.y + 2 },
      { x: done.x + done.w - 4, y: done.y + 10 }
    );
    expect(groupOrder(store)).toEqual(['board', 'done', 'todo']);
    expect(out()?.group).toBe('board');
    expect(out()?.x).toBeUndefined();
    await vi.waitFor(() =>
      expect(box(editor, 'todo').x).toBeGreaterThan(box(editor, 'done').x)
    );
  });

  it('moves a selected board whole by a drag on any column or card, by its corner', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const board = () =>
      store.getState().doc.groups?.find(g => g.id === 'board');
    const before = {
      todo: box(editor, 'todo'),
      done: box(editor, 'done'),
      a: box(editor, 'a'),
    };
    // Selected as Select all and the element list select it.
    store.select(['board']);
    // By a column's title: the board moves, and nothing joins or leaves it.
    sessions.drag(
      editor,
      { x: before.todo.x + 2, y: before.todo.y + 2 },
      { x: before.todo.x + 82, y: before.todo.y + 42 }
    );
    const corner = { x: board()?.x as number, y: board()?.y as number };
    expect(corner.x).toEqual(expect.any(Number));
    expect(corner.y).toEqual(expect.any(Number));
    expect(groupOrder(store)).toEqual(['board', 'todo', 'done']);
    expect(order(store)).toEqual(['a:todo', 'b:todo', 'c:todo', 'd:done']);
    expect(placed(store)).toEqual([]);
    expect(store.getState().selection).toEqual(['board']);
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(box(editor, 'a')).toMatchObject({
        x: before.a.x + 80,
        y: before.a.y + 40,
      });
    });
    expect(box(editor, 'done').x).toBe(before.done.x + 80);
    // By a card: the board again.
    const c = middle(box(editor, 'c'));
    sessions.drag(editor, c, { x: c.x + 10, y: c.y - 20 });
    expect(board()).toMatchObject({ x: corner.x + 10, y: corner.y - 20 });
    expect(order(store)).toEqual(['a:todo', 'b:todo', 'c:todo', 'd:done']);
    // Two steps, each undone and redone whole.
    expect(store.getState().history.undo).toHaveLength(2);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(board()?.x).toBeUndefined();
    expect(store.redo()).toBe(true);
    expect(board()).toMatchObject(corner);
    // A click on a column of the selected board picks the column out, and
    // a drag on it then moves the column alone, as with the board not
    // selected.
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(box(editor, 'todo').x).toBe(before.todo.x + 80);
    });
    const todo = box(editor, 'todo');
    const title = { x: todo.x + 2, y: todo.y + 2 };
    sessions.drag(editor, title, title);
    expect(store.getState().selection).toEqual(['todo']);
    const done = box(editor, 'done');
    sessions.drag(editor, title, {
      x: done.x + done.w - 4,
      y: done.y + 10,
    });
    expect(groupOrder(store)).toEqual(['board', 'done', 'todo']);
    expect(board()).toMatchObject(corner);
  });

  it('drags a column alone when the board is not selected', async () => {
    const { store, editor } = await sessions.open(BOARD);
    store.select(['a']);
    const todo = box(editor, 'todo');
    const done = box(editor, 'done');
    sessions.drag(
      editor,
      { x: todo.x + 2, y: todo.y + 2 },
      { x: done.x + done.w - 4, y: done.y + 10 }
    );
    expect(groupOrder(store)).toEqual(['board', 'done', 'todo']);
    expect(
      store.getState().doc.groups?.find(g => g.id === 'board')?.x
    ).toBeUndefined();
  });

  it('takes a column let go on open canvas beside a taller one out of the board', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const todo = box(editor, 'todo');
    const done = box(editor, 'done');
    // Inside the board's box, which is as tall as To do, but under Done,
    // where nothing of the board is drawn.
    const to = { x: done.x + 10, y: todo.y + todo.h - 4 };
    expect(to.y).toBeGreaterThan(done.y + done.h);
    sessions.drag(editor, { x: done.x + 2, y: done.y + 2 }, to);
    const g = store.getState().doc.groups?.find(x => x.id === 'done');
    expect(g?.group).toBeUndefined();
    expect(g).toMatchObject({
      x: Math.round(done.x) + 8,
      layout: { name: 'stack' },
    });
  });

  it('changes nothing on Escape, over the gap between columns, or into a locked column', async () => {
    const locked: DiagramDoc = {
      ...BOARD,
      groups: BOARD.groups?.map(g =>
        g.id === 'done' ? { ...g, locked: true } : g
      ),
    };
    const { store, editor } = await sessions.open(locked);
    const before = JSON.stringify(store.getState().doc);
    const a = middle(box(editor, 'a'));
    const d = middle(box(editor, 'd'));
    sessions.drag(editor, a, d, { release: false });
    expect(editor.getOverlay().drop).toBeNull();
    sessions.key('Escape');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    sessions.pointer(editor, window, 'pointerup', d);
    sessions.runFrames();
    expect(editor.getOverlay().ghost).toBeNull();
    sessions.drag(editor, a, d);
    const todo = box(editor, 'todo');
    sessions.drag(editor, a, { x: todo.x + todo.w + 16, y: a.y });
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('leaves a locked card to the selection rectangle', async () => {
    const doc: DiagramDoc = {
      ...BOARD,
      nodes: BOARD.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await sessions.open(doc);
    const before = JSON.stringify(store.getState().doc);
    sessions.drag(editor, middle(box(editor, 'a')), middle(box(editor, 'd')));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('joins a loose node moved onto a column at the gap under the pointer', async () => {
    const doc: DiagramDoc = {
      ...BOARD,
      nodes: [...BOARD.nodes, { id: 'x', label: 'Loose', x: 0, y: 700 }],
    };
    const { store, editor } = await sessions.open(doc);
    const a = box(editor, 'a');
    const b = box(editor, 'b');
    const gap = { x: a.x + 30, y: (a.y + a.h + b.y) / 2 };
    sessions.drag(editor, middle(box(editor, 'x')), gap, { release: false });
    expect(editor.getOverlay().drop?.id).toBe('todo');
    expect(editor.getOverlay().insert).not.toBeNull();
    sessions.pointer(editor, window, 'pointerup', gap);
    sessions.runFrames();
    expect(order(store)).toEqual([
      'a:todo',
      'x:todo',
      'b:todo',
      'c:todo',
      'd:done',
    ]);
    expect(placed(store)).toEqual([]);
  });
});

describe('adding in a stack', () => {
  it('adds a node after the selected card, or at the end of the selected column', async () => {
    const { store, editor } = await sessions.open(BOARD);
    store.select(['a']);
    const id = editor.place.add({ shape: 'rect', label: 'New' });
    expect(order(store)).toEqual([
      'a:todo',
      `${id}:todo`,
      'b:todo',
      'c:todo',
      'd:done',
    ]);
    expect(placed(store)).toEqual([]);
    store.select(['done']);
    const end = editor.place.add({ shape: 'rect', label: 'Last' });
    expect(order(store).at(-1)).toBe(`${end}:done`);
    expect(placed(store)).toEqual([]);
  });

  it('places a node clicked into a column at the gap under the pointer, with no place', async () => {
    const { store, editor } = await sessions.open(BOARD);
    editor.place.arm({ shape: 'rect', label: 'New' });
    const a = box(editor, 'a');
    const b = box(editor, 'b');
    const at = { x: a.x + 30, y: (a.y + a.h + b.y) / 2 };
    sessions.pointer(editor, sessions.svg(), 'pointermove', at);
    sessions.runFrames();
    expect(editor.getOverlay().insert).not.toBeNull();
    sessions.pointer(editor, sessions.svg(), 'pointerdown', at);
    sessions.pointer(editor, window, 'pointerup', at);
    sessions.runFrames();
    const id = store.getState().selection[0];
    expect(order(store).slice(0, 3)).toEqual([
      'a:todo',
      `${id}:todo`,
      'b:todo',
    ]);
    expect(placed(store)).toEqual([]);
  });

  it('types a text element into a column at the gap clicked, as one step', async () => {
    const { store, editor } = await sessions.open(BOARD);
    editor.setTool(TEXT_TOOL);
    const c = box(editor, 'c');
    const todo = box(editor, 'todo');
    const at = { x: c.x + 30, y: (c.y + c.h + todo.y + todo.h) / 2 };
    sessions.pointer(editor, sessions.svg(), 'pointerdown', at);
    sessions.pointer(editor, window, 'pointerup', at);
    sessions.runFrames();
    await vi.waitFor(() => expect(editor.getOverlay().field).not.toBeNull());
    editor.field({ type: 'input', value: 'Typed' });
    editor.field({
      type: 'key',
      key: 'Enter',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    sessions.runFrames();
    const doc = store.getState().doc;
    const added = doc.nodes.find(n => n.label === 'Typed');
    expect(added?.group).toBe('todo');
    expect(added?.x).toBeUndefined();
    expect(order(store).slice(0, 4).at(-1)).toBe(`${added?.id}:todo`);
    await vi.waitFor(() =>
      expect(box(editor, added?.id as string).y).toBeGreaterThan(c.y + c.h)
    );
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes.some(n => n.label === 'Typed')).toBe(
      false
    );
  });

  it('adds an empty column after the selected one, drawn and taking a drop', async () => {
    const { store, editor } = await sessions.open(BOARD);
    store.select(['todo']);
    store.run((await import('@drawsmith/core/edit')).frameSelection, {});
    const added = store.getState().selection[0] as string;
    expect(groupOrder(store)).toEqual(['board', 'todo', added, 'done']);
    await vi.waitFor(() => expect(box(editor, added).w).toBeGreaterThan(0));
    const fresh = box(editor, added);
    expect(fresh.x).toBeGreaterThan(box(editor, 'todo').x);
    expect(fresh.x).toBeLessThan(box(editor, 'done').x);
    sessions.drag(editor, middle(box(editor, 'a')), middle(fresh));
    expect(store.getState().doc.nodes.find(n => n.id === 'a')?.group).toBe(
      added
    );
  });

  it('opens the title field of a column the frame action adds, and keeps what is typed', async () => {
    const { store, editor } = await sessions.open(BOARD);
    store.select(['todo']);
    const steps = store.getState().history.undo.length;
    editor.perform({ type: 'command', name: 'frameSelection' });
    const added = store.getState().selection[0] as string;
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(editor.getOverlay().field?.id).toBe(added);
    });
    editor.field({ type: 'input', value: 'Doing' });
    editor.field({
      type: 'key',
      key: 'Enter',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    sessions.runFrames();
    const column = store.getState().doc.groups?.find(g => g.id === added);
    expect(column?.label).toBe('Doing');
    expect(store.getState().history.undo.length).toBe(steps + 2);
    // A frame round a selection has a title already: no field opens.
    store.select(['a']);
    editor.perform({ type: 'command', name: 'frameSelection' });
    await new Promise(r => setTimeout(r, 50));
    sessions.runFrames();
    expect(editor.getOverlay().field).toBeNull();
  });

  it('closes a column up when a card is deleted', async () => {
    const { store, editor } = await sessions.open(BOARD);
    const b = box(editor, 'b');
    store.select(['b']);
    sessions.key('Delete');
    sessions.runFrames();
    expect(store.getState().doc.nodes.some(n => n.id === 'b')).toBe(false);
    await vi.waitFor(() => expect(box(editor, 'c').y).toBe(b.y));
  });
});
