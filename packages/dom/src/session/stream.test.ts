// @vitest-environment happy-dom
import type { DiagramDoc, DiagramNode, Id, Point } from '@drawsmith/core';
import type { DiagramStore, OpenStep } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { CONNECT_TOOL } from './gestures/connect';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Text that arrives while a person edits, through the store's step for it,
// on a session in happy-dom: what the person holds is left as it is, the
// gestures go on over each new picture, and their steps lie above the
// writing's.

const t = setUpSessions();

/* A frame f holding m1 and m2, and two loose nodes. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'f', label: 'Frame' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'm1', label: 'M1', x: 0, y: 300, group: 'f' },
    { id: 'm2', label: 'M2', x: 200, y: 300, group: 'f' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function box(editor: EditorSession, id: Id) {
  const b =
    editor.getGeometry()?.nodes.find(n => n.id === id) ??
    editor.getGeometry()?.groups.find(g => g.id === id);
  if (!b) throw new Error(`${id} is not drawn`);
  return b;
}

function center(editor: EditorSession, id: Id): Point {
  const b = box(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function node(store: DiagramStore, id: Id): DiagramNode | undefined {
  return store.getState().doc.nodes.find(n => n.id === id);
}

function drawn(editor: EditorSession, id: Id): boolean {
  return !!editor.getGeometry()?.nodes.some(n => n.id === id);
}

/** Order of the nodes as the scene paints them. */
function order(editor: EditorSession): Id[] {
  return (editor.getScene()?.items ?? [])
    .filter(i => i.part === 'node')
    .map(i => i.id as Id);
}

/** Writes one node through the writing `w`, and waits for the picture
 *  that shows it. */
async function arrive(
  editor: EditorSession,
  w: OpenStep,
  n: DiagramNode
): Promise<void> {
  expect(w.apply([{ op: 'add', node: n }]).ok).toBe(true);
  // Frames are run while waiting too: on a busy machine a drawing can go
  // past its frame's time and finish on the next one.
  await vi.waitFor(() => {
    t.runFrames();
    expect(drawn(editor, n.id)).toBe(true);
  });
  t.runFrames();
}

describe('what a person holds', () => {
  it('names every member of a frame being dragged, and what the pointer is down on', async () => {
    const { store, editor } = await t.open(DOC);
    store.select(['f']);
    const f = box(editor, 'f');
    const title = { x: f.x + 12, y: f.y + 8 };
    t.pointer(editor, t.svg(), 'pointerdown', title);
    // Down, not moved: the frame is held, and nothing is recorded yet.
    expect([...editor.held()]).toEqual(['f']);
    t.pointer(editor, window, 'pointermove', { x: title.x + 40, y: title.y });
    t.runFrames();
    expect(new Set(editor.held())).toEqual(new Set(['f', 'm1', 'm2']));
    t.pointer(editor, window, 'pointerup', { x: title.x + 40, y: title.y });
    t.runFrames();
    expect(editor.held().size).toBe(0);
  });

  it('names the node whose text field is open, and the box with a selected row', async () => {
    const { store, editor } = await t.open(DOC);
    store.select(['a']);
    t.key('Enter');
    t.runFrames();
    expect(editor.getOverlay().field?.id).toBe('a');
    expect([...editor.held()]).toEqual(['a']);
    editor.field({
      type: 'key',
      key: 'Escape',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    expect(editor.held().size).toBe(0);
  });
});

describe('a drag while text arrives', () => {
  it('keeps the dragged node lifted, its place, and its own undo step', async () => {
    const { store, editor } = await t.open(DOC);
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointermove', { x: a.x + 20, y: a.y + 20 });
    t.runFrames();
    const w = store.stream();
    for (let i = 0; i < 10; i++) {
      await arrive(editor, w, {
        id: `n${i}`,
        label: `N${i}`,
        x: 600 + (i % 5) * 160,
        y: 400 + Math.floor(i / 5) * 120,
      });
      expect(order(editor).at(-1)).toBe('a');
      expect(box(editor, 'a')).toMatchObject({
        x: node(store, 'a')?.x,
        y: node(store, 'a')?.y,
      });
      t.pointer(editor, window, 'pointermove', {
        x: a.x + 20 + i * 4,
        y: a.y + 20,
      });
      t.runFrames();
    }
    t.pointer(editor, window, 'pointerup', { x: a.x + 56, y: a.y + 20 });
    t.runFrames();
    w.end();
    const moved = node(store, 'a');
    expect(moved?.x).toBeGreaterThan(40);
    // The drag is one step above the writing: undo takes back the drag
    // alone, and what was written stays.
    const { history } = store.getState();
    expect(history.undo.map(s => s.name.command)).toEqual(['moveBy', 'stream']);
    expect(store.undo()).toBe(true);
    expect(node(store, 'a')).toMatchObject({ x: 0, y: 0 });
    expect(store.getState().doc.nodes).toHaveLength(14);
  });

  it('snaps to a box that arrived during the drag', async () => {
    const { store, editor } = await t.open(DOC);
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointermove', { x: a.x + 10, y: a.y + 100 });
    t.runFrames();
    const w = store.stream();
    await arrive(editor, w, { id: 'x', label: 'X', x: 600, y: 153 });
    // Within reach of the new box's top, the dragged node lines up with it.
    t.pointer(editor, window, 'pointermove', { x: a.x + 10, y: a.y + 150 });
    t.runFrames();
    t.pointer(editor, window, 'pointerup', { x: a.x + 10, y: a.y + 150 });
    t.runFrames();
    expect(node(store, 'a')?.y).toBe(153);
  });

  it('keeps a picture drawn while the dragged node moved on, at its place now', async () => {
    const { store, editor } = await t.open(DOC);
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointermove', { x: a.x + 20, y: a.y });
    t.runFrames();
    const w = store.stream();
    w.apply([{ op: 'add', node: { id: 'n', label: 'N', x: 700, y: 500 } }]);
    // The drag goes on before the growth is shown.
    t.pointer(editor, window, 'pointermove', { x: a.x + 80, y: a.y });
    t.runFrames();
    await vi.waitFor(() => expect(drawn(editor, 'n')).toBe(true));
    t.runFrames();
    expect(box(editor, 'a').x).toBe(node(store, 'a')?.x);
    expect(node(store, 'a')?.x).toBe(80);
    t.pointer(editor, window, 'pointerup', { x: a.x + 80, y: a.y });
  });

  it('puts the node back on Escape, and leaves what was written and the redo list', async () => {
    const { store, editor } = await t.open(DOC);
    store.apply([{ op: 'update', id: 'b', set: { label: 'Bee' } }]);
    store.undo();
    const redo = store.getState().history.redo.map(s => s.id);
    expect(redo).toHaveLength(1);
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointermove', { x: a.x + 50, y: a.y + 50 });
    t.runFrames();
    const w = store.stream();
    await arrive(editor, w, { id: 'n', label: 'N', x: 700, y: 500 });
    t.pointer(editor, window, 'pointermove', { x: a.x + 90, y: a.y + 50 });
    t.runFrames();
    await arrive(editor, w, { id: 'o', label: 'O', x: 900, y: 500 });
    t.key('Escape');
    t.runFrames();
    expect(node(store, 'a')).toMatchObject({ x: 0, y: 0 });
    expect(node(store, 'n')).toBeDefined();
    expect(node(store, 'o')).toBeDefined();
    expect(store.getState().history.redo.map(s => s.id)).toEqual(redo);
    await vi.waitFor(() => expect(box(editor, 'a')).toMatchObject({ x: 0 }));
    expect(order(editor).slice(0, 4)).toEqual(['a', 'b', 'm1', 'm2']);
  });
});

describe('other gestures while text arrives', () => {
  it('goes on typing in a text field, as one step above the writing', async () => {
    const { store, editor } = await t.open(DOC);
    store.select(['a']);
    t.key('Enter');
    t.runFrames();
    const serial = editor.getOverlay().field?.serial;
    editor.field({ type: 'input', value: 'Al' });
    t.runFrames();
    const w = store.stream();
    await arrive(editor, w, { id: 'n', label: 'N', x: 700, y: 500 });
    expect(w.apply([{ op: 'update', id: 'n', set: { label: 'Nn' } }]).ok).toBe(
      true
    );
    await vi.waitFor(() =>
      expect(editor.getScene()?.items.length).toBeGreaterThan(0)
    );
    t.runFrames();
    // The same field, with what was typed.
    expect(editor.getOverlay().field?.serial).toBe(serial);
    editor.field({ type: 'input', value: 'Alpha' });
    t.runFrames();
    editor.field({
      type: 'key',
      key: 'Enter',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    t.runFrames();
    w.end();
    expect(node(store, 'a')?.label).toBe('Alpha');
    expect(store.getState().history.undo[1]?.name.command).toBe('stream');
    store.undo();
    expect(node(store, 'a')?.label).toBe('A');
    expect(node(store, 'n')?.label).toBe('Nn');
  });

  it('selects a box that arrived inside the selection rectangle', async () => {
    const { store, editor } = await t.open(DOC);
    const from = { x: 560, y: 380 };
    t.pointer(editor, t.svg(), 'pointerdown', from);
    t.pointer(editor, window, 'pointermove', { x: 1000, y: 700 });
    t.runFrames();
    const w = store.stream();
    await arrive(editor, w, { id: 'n', label: 'N', x: 700, y: 500 });
    t.pointer(editor, window, 'pointermove', { x: 1010, y: 720 });
    t.runFrames();
    t.pointer(editor, window, 'pointerup', { x: 1010, y: 720 });
    t.runFrames();
    expect(store.getState().selection).toEqual(['n']);
  });

  it('draws a line to a box that arrived while it was drawn, as the person’s step', async () => {
    const { store, editor } = await t.open(DOC);
    editor.setTool(CONNECT_TOOL);
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointermove', { x: a.x + 40, y: a.y + 200 });
    t.runFrames();
    expect(editor.held().has('a')).toBe(true);
    const w = store.stream();
    await arrive(editor, w, { id: 'n', label: 'N', x: 700, y: 500 });
    const n = center(editor, 'n');
    t.pointer(editor, window, 'pointermove', n);
    t.runFrames();
    t.pointer(editor, window, 'pointerup', n);
    t.runFrames();
    w.end();
    const line = store.getState().doc.edges.find(e => e.to === 'n');
    expect(line).toMatchObject({ from: 'a', to: 'n' });
    expect(
      store
        .getState()
        .history.undo.map(s => s.name.command)
        .slice(1)
    ).toEqual(['stream']);
    store.undo();
    expect(store.getState().doc.edges.some(e => e.to === 'n')).toBe(false);
    expect(node(store, 'n')).toBeDefined();
  });
});

describe('the view while text arrives', () => {
  it('follows what is written while fitted, and lets go at the first press', async () => {
    const { store, editor } = await t.open(DOC);
    expect(editor.viewport.isFitted()).toBe(true);
    const w = store.stream();
    await arrive(editor, w, { id: 'far', label: 'Far', x: 3000, y: 2000 });
    expect(editor.viewport.isFitted()).toBe(true);
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointerup', a);
    // The press moved nothing, so the view is still the fitted one.
    expect(editor.viewport.isFitted()).toBe(true);
    const view = editor.viewport.get();
    await arrive(editor, w, { id: 'farther', label: 'F', x: 5000, y: 3000 });
    expect(editor.viewport.get()).toEqual(view);
    expect(editor.viewport.isFitted()).toBe(false);
  });
});

/* A whole-document mind map: the root, two topics and two leaves. */
const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'r', label: 'Root' },
    { id: 'a', label: 'Alpha' },
    { id: 'a1', label: 'One' },
    { id: 'a2', label: 'Two' },
    { id: 'b', label: 'Beta' },
  ],
  edges: [
    { id: 'ra', from: 'r', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'r', to: 'b', toHead: 'none' },
  ],
};

function kids(store: DiagramStore, id: Id): Id[] {
  return store
    .getState()
    .doc.edges.filter(e => e.from === id)
    .map(e => e.to);
}

/** Writes a leaf `id` under `parent` through `w`, in the region the map
 *  is edited as, and waits for it. */
async function leaf(
  editor: EditorSession,
  store: DiagramStore,
  w: OpenStep,
  parent: Id,
  id: Id
): Promise<void> {
  const group = node(store, parent)?.group;
  expect(
    w.apply([
      {
        op: 'add',
        node: { id, label: id.toUpperCase(), ...(group ? { group } : {}) },
      },
      { op: 'add', edge: { id: `${parent}-${id}`, from: parent, to: id } },
    ]).ok
  ).toBe(true);
  await vi.waitFor(() => expect(drawn(editor, id)).toBe(true));
  t.runFrames();
}

describe('copies while text arrives', () => {
  it('a copy made with Mod+D is the person’s own step above the writing', async () => {
    const { store, editor } = await t.open(DOC);
    const w = store.stream();
    await arrive(editor, w, { id: 'n', label: 'N', x: 700, y: 500 });
    store.select(['a']);
    t.key('d', { metaKey: true });
    t.key('d', { ctrlKey: true });
    const copy = store.getState().selection[0] as Id;
    expect(copy).not.toBe('a');
    expect(node(store, copy)?.label).toBe('A');
    await arrive(editor, w, { id: 'o', label: 'O', x: 900, y: 500 });
    w.end();
    const { history } = store.getState();
    expect(history.undo.map(s => s.name.command)).toEqual([
      'duplicate',
      'stream',
    ]);
    expect(store.undo()).toBe(true);
    expect(node(store, copy)).toBeUndefined();
    expect(node(store, 'n')).toBeDefined();
    expect(node(store, 'o')).toBeDefined();
    expect(store.undo()).toBe(true);
    expect(node(store, 'n')).toBeUndefined();
    expect(node(store, 'a')).toBeDefined();
  });

  it('a copy landed by an Alt drag onto a topic is the person’s own step above the writing', async () => {
    const { store, editor } = await t.open(MAP);
    const w = store.stream();
    await leaf(editor, store, w, 'b', 'b1');
    const from = box(editor, 'a2');
    const onto = box(editor, 'b1');
    t.drag(
      editor,
      { x: from.x + from.w / 2, y: from.y + from.h / 2 },
      { x: onto.x + onto.w / 2, y: onto.y + onto.h / 2 },
      { init: { altKey: true } }
    );
    const copy = store.getState().selection[0] as Id;
    expect(copy).not.toBe('a2');
    expect(kids(store, 'a')).toEqual(['a1', 'a2']);
    expect(kids(store, 'b1')).toEqual([copy]);
    await leaf(editor, store, w, 'b', 'b2');
    w.end();
    const names = store.getState().history.undo.map(s => s.name.command);
    expect(names).toHaveLength(2);
    expect(names[1]).toBe('stream');
    expect(store.undo()).toBe(true);
    expect(node(store, copy)).toBeUndefined();
    expect(kids(store, 'b')).toEqual(['b1', 'b2']);
    expect(store.undo()).toBe(true);
    expect(kids(store, 'b')).toEqual([]);
  });
});

describe('a mind map topic’s field while text arrives', () => {
  /** The weight and size of the text a node is drawn in. */
  function look(editor: EditorSession, id: Id) {
    const text = editor
      .getScene()
      ?.items.find(i => i.id === id && i.part === 'node')
      ?.elements.find(e => e.type === 'text');
    if (text?.type !== 'text') throw new Error(`${id} has no text`);
    return { fontWeight: text.fontWeight, fontSize: text.fontSize };
  }

  function field(editor: EditorSession, id: Id) {
    const f = editor.getOverlay().field;
    expect(f?.id).toBe(id);
    return { fontWeight: f?.fontWeight, fontSize: f?.fontSize };
  }

  it('opens in the look of the topic’s place, for a topic written before and one just written', async () => {
    const { store, editor } = await t.open(MAP);
    const w = store.stream();
    await leaf(editor, store, w, 'a', 'a3');
    // The field hides the text it is over: read the drawn looks first.
    const drawnA1 = look(editor, 'a1');
    const drawnA3 = look(editor, 'a3');
    const root = look(editor, 'r');
    expect(drawnA3).toEqual(drawnA1);
    // A leaf, never the root's bolder text, as it is drawn.
    store.select(['a1']);
    t.key('F2');
    const one = field(editor, 'a1');
    expect(one).toEqual(drawnA1);
    expect(one).not.toEqual(root);
    editor.field({
      type: 'key',
      key: 'Escape',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    // The topic the text just wrote opens as its siblings do.
    store.select(['a3']);
    t.key('F2');
    expect(field(editor, 'a3')).toEqual(one);
    // More text arrives while the field is open: it stays in that look.
    await leaf(editor, store, w, 'b', 'b1');
    expect(field(editor, 'a3')).toEqual(one);
    w.end();
  });
});
