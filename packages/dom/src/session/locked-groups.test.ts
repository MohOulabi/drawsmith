// @vitest-environment happy-dom
import type { DiagramDoc, Id, Point, Rect } from '@drawsmith/core';
import { type DiagramStore, setLocked } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { TEXT_TOOL } from './gestures/text';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// A lock on a frame, a mind map region and a kanban column holds what it
// holds still through every pointer and key path a person has, and lets
// go of it once unlocked.

const s = setUpSessions();

/* A locked frame `plan` holding a and b; a loose node c beside it. */
const FRAME: DiagramDoc = {
  version: 1,
  groups: [{ id: 'plan', label: 'Plan', locked: true }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60, group: 'plan' },
    { id: 'b', label: 'B', x: 200, y: 0, w: 120, h: 60, group: 'plan' },
    { id: 'c', label: 'C', x: 600, y: 300, w: 120, h: 60 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/* A board whose first column is locked. */
const BOARD: DiagramDoc = {
  version: 1,
  groups: [
    {
      id: 'board',
      frame: false,
      layout: { name: 'stack', axis: 'across', gap: 32 },
    },
    {
      id: 'todo',
      label: 'To do',
      group: 'board',
      layout: { name: 'stack' },
      locked: true,
    },
    { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
  ],
  nodes: [
    { id: 'a', label: 'Write the brief', w: 240, group: 'todo' },
    { id: 'b', label: 'Draw the columns', w: 240, group: 'todo' },
    { id: 'd', label: 'Set up the repository', w: 240, group: 'done' },
  ],
  edges: [],
};

/* A mind map region, locked, beside a loose node. */
const MAP: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'map', frame: false, layout: { name: 'radial' }, locked: true },
  ],
  nodes: [
    { id: 'r', label: 'Root', group: 'map' },
    { id: 'm', label: 'Alpha', group: 'map' },
    { id: 'n', label: 'Beta', group: 'map' },
    { id: 'z', label: 'Loose', x: 900, y: 0, w: 120, h: 60 },
  ],
  edges: [
    { id: 'rm', from: 'r', to: 'm', toHead: 'none' },
    { id: 'rn', from: 'r', to: 'n', toHead: 'none' },
  ],
};

function box(editor: EditorSession, id: Id): Rect {
  const g = editor.getGeometry();
  const b = g?.nodes.find(n => n.id === id) ?? g?.groups.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

const middle = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

const text = (store: DiagramStore) => JSON.stringify(store.getState().doc);

const node = (store: DiagramStore, id: Id) =>
  store.getState().doc.nodes.find(n => n.id === id);

const order = (store: DiagramStore) =>
  store.getState().doc.nodes.map(n => `${n.id}:${n.group ?? ''}`);

describe('a member of a locked frame', () => {
  it('is selected but not moved, resized, turned, renamed or deleted', async () => {
    const { store, editor } = await s.open(FRAME);
    const before = text(store);
    const a = middle(box(editor, 'a'));
    s.pointer(editor, s.svg(), 'pointerdown', a);
    s.pointer(editor, window, 'pointerup', a);
    expect(store.getState().selection).toEqual(['a']);
    // No handles to resize or turn it by.
    expect(editor.getOverlay().handles).toEqual([]);
    expect(editor.getOverlay().rotate).toBeNull();
    // A drag draws the selection rectangle instead.
    s.drag(editor, a, { x: a.x + 80, y: a.y + 60 }, { release: false });
    expect(editor.getOverlay().marquee).not.toBeNull();
    s.pointer(editor, window, 'pointerup', { x: a.x + 80, y: a.y + 60 });
    store.select(['a']);
    // The keys: arrows, Delete, Enter, a typed letter, resize by key.
    for (const k of ['ArrowRight', 'Delete', 'Backspace', 'Enter', 'F2', 'x'])
      s.key(k);
    s.key('ArrowRight', { ctrlKey: true });
    s.key('ArrowRight', { altKey: true, shiftKey: true });
    s.runFrames();
    expect(editor.getOverlay().field).toBeNull();
    // A double click opens no field either.
    s.svg().dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: editor.viewport.toClient(a.x, a.y).x,
        clientY: editor.viewport.toClient(a.x, a.y).y,
        button: 0,
      })
    );
    expect(editor.getOverlay().field).toBeNull();
    expect(text(store)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('takes no line from a connection point', async () => {
    const { store, editor } = await s.open(FRAME);
    store.select(['c']);
    s.runFrames();
    const ports = editor.getOverlay().connect?.ports ?? [];
    const from = ports[0];
    if (!from) throw new Error('no point on c');
    const before = text(store);
    s.drag(editor, from, middle(box(editor, 'a')));
    expect(text(store)).toBe(before);
  });

  it('lets nothing in: a node dragged over the frame stays out of it', async () => {
    const { store, editor } = await s.open(FRAME);
    const c = middle(box(editor, 'c'));
    const plan = box(editor, 'plan');
    s.drag(editor, c, { x: plan.x + 20, y: plan.y + plan.h - 10 });
    expect(editor.getOverlay().drop).toBeNull();
    expect(node(store, 'c')?.group).toBeUndefined();
  });

  it('takes no text typed in it with the text tool', async () => {
    const { store, editor } = await s.open(FRAME);
    const before = text(store);
    const plan = box(editor, 'plan');
    const inside = { x: plan.x + 150, y: plan.y + plan.h - 8 };
    editor.setTool(TEXT_TOOL);
    s.pointer(editor, s.svg(), 'pointerdown', inside);
    s.pointer(editor, window, 'pointerup', inside);
    s.runFrames();
    expect(editor.getOverlay().field).toBeNull();
    expect(text(store)).toBe(before);
  });

  it('is no drop target for a shape from the palette', async () => {
    const { store, editor } = await s.open(FRAME);
    const plan = box(editor, 'plan');
    const inside = { x: plan.x + 150, y: plan.y + plan.h - 8 };
    editor.place.arm({ shape: 'rect', label: 'N', w: 40, h: 20 });
    s.pointer(editor, s.svg(), 'pointermove', inside);
    s.runFrames();
    expect(editor.getOverlay().ghost).not.toBeNull();
    expect(editor.getOverlay().drop).toBeNull();
    s.pointer(editor, s.svg(), 'pointerdown', inside);
    s.pointer(editor, window, 'pointerup', inside);
    s.runFrames();
    // As a node dragged over it, the shape lands beside the frame's
    // members and never in it.
    const added = store.getState().doc.nodes.find(n => n.label === 'N');
    expect(added?.group).toBeUndefined();
  });

  it('moves again once the frame is unlocked, as one undo step', async () => {
    const { store, editor } = await s.open(FRAME);
    store.run(setLocked, { ids: ['plan'], locked: false });
    s.runFrames();
    const unlocked = text(store);
    const a = middle(box(editor, 'a'));
    s.drag(editor, a, { x: a.x + 40, y: a.y + 30 }, { mod: true });
    expect(node(store, 'a')).toMatchObject({ x: 40, y: 30, group: 'plan' });
    expect(store.undo()).toBe(true);
    expect(text(store)).toBe(unlocked);
  });
});

describe('a locked column', () => {
  it('keeps its cards in and others out, in their order', async () => {
    const { store, editor } = await s.open(BOARD);
    const start = order(store);
    // A card of it dragged to the other column.
    const d = box(editor, 'd');
    s.drag(editor, middle(box(editor, 'b')), { x: d.x + 20, y: d.y + 2 });
    expect(order(store)).toEqual(start);
    // A card of it dragged above its first card.
    const a = box(editor, 'a');
    s.drag(editor, middle(box(editor, 'b')), { x: a.x + 20, y: a.y + 2 });
    expect(order(store)).toEqual(start);
    // A card of the other column dropped into it.
    s.drag(editor, middle(d), { x: a.x + 20, y: a.y + a.h + 2 });
    expect(order(store)).toEqual(start);
    expect(store.getState().canUndo).toBe(false);
  });

  it('lets go of them once unlocked', async () => {
    const { store, editor } = await s.open(BOARD);
    store.run(setLocked, { ids: ['todo'], locked: false });
    s.runFrames();
    const unlocked = text(store);
    const d = box(editor, 'd');
    s.drag(editor, middle(box(editor, 'b')), { x: d.x + 20, y: d.y + 2 });
    expect(node(store, 'b')?.group).toBe('done');
    expect(store.undo()).toBe(true);
    expect(text(store)).toBe(unlocked);
  });
});

describe('a locked mind map region', () => {
  it('adds no topic with Tab or Enter and takes no topic dragged onto another', async () => {
    const { store, editor } = await s.open(MAP);
    const before = text(store);
    store.select(['m']);
    s.key('Tab');
    s.key('Enter');
    s.runFrames();
    s.drag(editor, middle(box(editor, 'n')), middle(box(editor, 'm')));
    expect(text(store)).toBe(before);
    // Its branches are locked with it: no Delete.
    store.select(['rm']);
    s.key('Delete');
    expect(text(store)).toBe(before);
  });

  it('adds a topic again once unlocked', async () => {
    const { store } = await s.open(MAP);
    store.run(setLocked, { ids: ['map'], locked: false });
    s.runFrames();
    const unlocked = text(store);
    store.select(['m']);
    s.key('Tab');
    s.runFrames();
    expect(store.getState().doc.nodes.length).toBe(5);
    const made = store.getState().selection[0] as Id;
    expect(node(store, made)?.group).toBe('map');
    while (store.getState().canUndo && text(store) !== unlocked) store.undo();
    expect(text(store)).toBe(unlocked);
  });
});
