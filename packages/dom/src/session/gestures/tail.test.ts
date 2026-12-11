// @vitest-environment happy-dom
import type { DiagramDoc, DiagramNode, NodeBox } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { stepLabel } from '../../labels';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';

const sessions = setUpSessions();

/* Three lifelines and three messages, with a bar on B over the first two. */
const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    {
      id: 'bar',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'c', to: 'a', variant: 'message', label: 'placed' },
  ],
};

/* The same diagram as a region beside a box. */
const CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: [...SEQ.edges, { id: 'plain', from: 'box', to: 'a' }],
};

function head(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

/** Where the end of `id`'s tail is drawn. */
function end(editor: EditorSession, id: string): { x: number; y: number } {
  const b = head(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h + (b.stem ?? 0) };
}

function line(editor: EditorSession, id: string): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

const node = (store: DiagramStore, id: string): DiagramNode | undefined =>
  store.getState().doc.nodes.find(n => n.id === id);

/** Waits until the drawing shows the document as it stands. */
async function settled(
  editor: EditorSession,
  store: DiagramStore
): Promise<void> {
  await vi.waitFor(() => {
    sessions.runFrames();
    for (const n of store.getState().doc.nodes) {
      if (n.shape !== 'lifeline') continue;
      const b = head(editor, n.id);
      if (n.stem !== undefined) expect(b.stem).toBe(n.stem);
      if (n.w !== undefined) expect([b.w, b.h]).toEqual([n.w, n.h]);
    }
  });
}

const lastStep = (store: DiagramStore): string => {
  const step = store.getState().history.undo[0]?.name;
  return step ? stepLabel(step) : '';
};

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('the tail of a lifeline in %s', (_, doc) => {
  it('shows a handle at the end of the selected lifeline tail', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['c']);
    sessions.runFrames();
    const tail = editor.getOverlay().handles.find(h => h.handle === 'tail');
    expect(tail).toEqual({ handle: 'tail', ...end(editor, 'c') });
  });

  it('drags longer as one undo step, and reads the length into the document', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['c']);
    sessions.runFrames();
    const was = head(editor, 'c').stem ?? 0;
    const at = end(editor, 'c');
    const box = doc.nodes.find(n => n.id === 'box');
    sessions.drag(editor, at, { x: at.x, y: at.y + 80 });
    expect(node(store, 'c')?.stem).toBe(Math.round(was + 80));
    expect(node(store, 'c')?.x).toBeUndefined();
    await vi.waitFor(() =>
      expect(head(editor, 'c').stem).toBe(Math.round(was + 80))
    );
    // Nothing else changed, the box beside it included.
    expect(node(store, 'b')?.stem).toBeUndefined();
    if (box) expect(node(store, 'box')).toEqual(box);
    expect(lastStep(store)).toBe("Resized Payments's tail");
    expect(editor.getAnnouncement()).toBe(
      `The tail of Payments is ${Math.round(was + 80)} long.`
    );
    expect(store.undo()).toBe(true);
    expect(node(store, 'c')?.stem).toBeUndefined();
    expect(store.getState().history.undo.length).toBe(0);
  });

  it('stops at the last thing on its lifeline, with a bar and words', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['b']);
    sessions.runFrames();
    const at = end(editor, 'b');
    sessions.drag(editor, at, { x: at.x, y: -500 }, { release: false });
    const o = editor.getOverlay();
    expect(o.hint?.text).toBe('Stops at charge');
    expect(o.stop).not.toBeNull();
    // The bar on B ends below the message it stops at.
    const stopY = o.stop?.from.y ?? 0;
    expect(stopY).toBeGreaterThanOrEqual(line(editor, 'm1'));
    sessions.pointer(editor, window, 'pointerup', { x: at.x, y: -500 });
    sessions.runFrames();
    await settled(editor, store);
    const h = head(editor, 'b');
    expect(node(store, 'b')?.stem).toBe(Math.ceil(stopY - h.y - h.h));
    expect(end(editor, 'b').y).toBeGreaterThanOrEqual(line(editor, 'm1'));
    expect(editor.getOverlay().stop).toBeNull();
    expect(editor.getAnnouncement()).toBe('Stops at charge');
  });

  it('changes nothing on a locked lifeline, and says so', async () => {
    const locked: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await sessions.open(locked);
    store.select(['c']);
    sessions.runFrames();
    const at = end(editor, 'c');
    sessions.drag(editor, at, { x: at.x, y: at.y + 80 });
    expect(node(store, 'c')?.stem).toBeUndefined();
    expect(store.getState().history.undo.length).toBe(0);
    expect(editor.getAnnouncement()).toBe(
      'Locked, so the sequence diagram did not change.'
    );
  });

  it('shows no handles when resizing is off', async () => {
    const { store, editor } = await sessions.open(doc, {
      abilities: { resize: false },
    });
    store.select(['c']);
    sessions.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
  });

  it('grows and shrinks by the resize chord, stopping at the last thing', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['a']);
    sessions.runFrames();
    const was = head(editor, 'a').stem ?? 0;
    sessions.key('ArrowDown', { ctrlKey: true });
    sessions.key('ArrowDown', { ctrlKey: true });
    sessions.runFrames();
    expect(node(store, 'a')?.stem).toBe(Math.round(was) + 2);
    for (let i = 0; i < 400; i++) sessions.key('ArrowUp', { ctrlKey: true });
    sessions.runFrames();
    await settled(editor, store);
    expect(end(editor, 'a').y).toBeGreaterThanOrEqual(line(editor, 'm2'));
    expect(end(editor, 'a').y).toBeLessThan(line(editor, 'm2') + 1);
    // Wider by the chord across.
    const w = head(editor, 'a').w;
    sessions.key('ArrowRight', { ctrlKey: true });
    sessions.runFrames();
    expect(node(store, 'a')?.w).toBe(w + 1);
  });
});

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('the header of a lifeline in %s', (_, doc) => {
  it('has handles on its sides and bottom only', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['b']);
    sessions.runFrames();
    const names = editor
      .getOverlay()
      .handles.map(h => h.handle)
      .sort();
    expect(names).toEqual(['e', 's', 'se', 'sw', 'tail', 'w']);
  });

  it('grows from the side dragged and writes its size, never a place', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['b']);
    sessions.runFrames();
    const b = head(editor, 'b');
    const a = head(editor, 'a');
    const c = head(editor, 'c');
    const e = editor.getOverlay().handles.find(h => h.handle === 'e');
    if (!e) throw new Error('no handle');
    sessions.drag(editor, e, { x: e.x + 30, y: e.y + 20 }, { mod: true });
    await settled(editor, store);
    const n = node(store, 'b');
    expect(n?.w).toBe(Math.round(b.w + 30));
    expect(n?.x).toBeUndefined();
    expect(n?.y).toBeUndefined();
    // Only the side dragged moves: the other side and the other lifelines
    // stay where they were drawn.
    expect(head(editor, 'b').x).toBe(b.x);
    expect(head(editor, 'a')).toMatchObject({ x: a.x, y: a.y });
    expect(head(editor, 'c')).toMatchObject({ x: c.x, y: c.y });
    // And from the left side the same, the right side staying.
    store.select(['b']);
    sessions.runFrames();
    const b1 = head(editor, 'b');
    const w = editor.getOverlay().handles.find(h => h.handle === 'w');
    if (!w) throw new Error('no handle');
    sessions.drag(editor, w, { x: w.x - 20, y: w.y }, { mod: true });
    await settled(editor, store);
    expect(head(editor, 'b').x + head(editor, 'b').w).toBe(b1.x + b1.w);
    expect(head(editor, 'b').w).toBe(b1.w + 20);
    expect(head(editor, 'c')).toMatchObject({ x: c.x, y: c.y });
    expect(store.undo()).toBe(true);
    // The tail hangs from the new bottom.
    const s = editor.getOverlay().handles.find(h => h.handle === 's');
    if (!s) throw new Error('no handle');
    sessions.drag(editor, s, { x: s.x, y: s.y + 20 }, { mod: true });
    await settled(editor, store);
    expect(node(store, 'b')?.h).toBe(Math.round(b.h + 20));
    expect(head(editor, 'b').y + head(editor, 'b').h).toBe(b.y + b.h + 20);
    expect(lastStep(store)).toBe('Resized Orders');
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(node(store, 'b')?.w).toBeUndefined();
  });
});
