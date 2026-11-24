// @vitest-environment happy-dom
import type { DiagramDoc, Geometry, Rect } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Laying a diagram out again from the session: all of it, the selection,
// in a direction, round a locked node, and undone and redone.

/* A chain a → b → c → d piled up where a person dropped them, e locked
   off to the side, and c and d in a frame. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'g', label: 'Group' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 30, y: 20 },
    { id: 'c', label: 'C', x: 300, y: 400, group: 'g' },
    { id: 'd', label: 'D', x: 340, y: 380, group: 'g' },
    { id: 'e', label: 'E', x: 900, y: 50, locked: true },
    { id: 'f', label: 'F', x: 600, y: 600 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 200, y: 200 }] },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'cd', from: 'c', to: 'd' },
    { id: 'de', from: 'd', to: 'e' },
    { id: 'ef', from: 'e', to: 'f' },
  ],
};

const s = setUpSessions();

function overlaps(g: Geometry): string[] {
  const out: string[] = [];
  g.nodes.forEach((p, i) => {
    for (const q of g.nodes.slice(i + 1))
      if (
        p.x < q.x + q.w &&
        q.x < p.x + p.w &&
        p.y < q.y + q.h &&
        q.y < p.y + p.h
      )
        out.push(`${p.id} ${q.id}`);
  });
  return out;
}

function box(editor: EditorSession, id: string): Rect | undefined {
  return editor.getGeometry()?.nodes.find(n => n.id === id);
}

/** Runs an auto layout and waits for it and the picture it gives. */
async function layOut(
  store: DiagramStore,
  editor: EditorSession,
  name: 'autoLayout' | 'autoLayoutSelection',
  args?: unknown
): Promise<void> {
  const version = store.getState().version;
  expect(
    editor.perform({ type: 'command', name, ...(args ? { args } : {}) })
  ).toBe(true);
  expect(editor.isBusy()).toBe(true);
  await vi.waitFor(() => expect(editor.isBusy()).toBe(false));
  expect(store.getState().version).toBeGreaterThan(version);
  await settled(store, editor);
}

/** Waits until the picture shows the store's document. */
async function settled(
  store: DiagramStore,
  editor: EditorSession
): Promise<void> {
  await vi.waitFor(() => {
    const doc = store.getState().doc;
    for (const n of doc.nodes)
      expect([box(editor, n.id)?.x, box(editor, n.id)?.y]).toEqual([n.x, n.y]);
  });
  s.runFrames();
}

function picture(editor: EditorSession): string {
  return JSON.stringify(editor.getGeometry());
}

describe('laying the whole diagram out again', () => {
  it('lays it out afresh round the locked node, as one undo step', async () => {
    const { store, editor } = await s.open(DOC);
    const before = picture(editor);
    const was = JSON.stringify(store.getState().doc);
    await layOut(store, editor, 'autoLayout');
    const g = editor.getGeometry() as Geometry;
    expect(overlaps(g)).toEqual([]);
    const doc = store.getState().doc;
    expect(doc.nodes.find(n => n.id === 'e')).toMatchObject({ x: 900, y: 50 });
    expect(doc.edges.find(e => e.id === 'ab')?.waypoints).toBeUndefined();
    // a feeds b feeds c feeds d, top to bottom.
    const y = (id: string) => box(editor, id)?.y ?? 0;
    expect(y('a') < y('b') && y('b') < y('c') && y('c') < y('d')).toBe(true);
    // Every position written is a whole unit, as the first layout's are.
    expect(doc.nodes.every(n => Number.isInteger(n.x))).toBe(true);
    // Nodes glide from where they were.
    const glide = editor.getGlide();
    expect(glide?.from.get('a')).toMatchObject({ x: 0, y: 0 });
    expect(glide?.from.has('e')).toBe(false);
    const after = picture(editor);

    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(was);
    expect(store.getState().canUndo).toBe(false);
    await vi.waitFor(() => expect(picture(editor)).toBe(before));
    store.redo();
    await vi.waitFor(() => expect(picture(editor)).toBe(after));
  });

  it('lays it out in a direction, setting the document’s too', async () => {
    const { store, editor } = await s.open(DOC);
    await layOut(store, editor, 'autoLayout', { direction: 'LR' });
    expect(store.getState().doc.direction).toBe('LR');
    const x = (id: string) => box(editor, id)?.x ?? 0;
    expect(x('a') < x('b') && x('b') < x('c') && x('c') < x('d')).toBe(true);
    expect(overlaps(editor.getGeometry() as Geometry)).toEqual([]);
  });

  it('lets a second request take the place of the first', async () => {
    const { store, editor } = await s.open(DOC);
    editor.perform({ type: 'command', name: 'autoLayout' });
    editor.perform({
      type: 'command',
      name: 'autoLayout',
      args: { direction: 'RL' },
    });
    await vi.waitFor(() => expect(editor.isBusy()).toBe(false));
    expect(store.getState().doc.direction).toBe('RL');
    store.undo();
    expect(store.getState().canUndo).toBe(false);
  });

  it('does nothing where nothing is free to move', async () => {
    const { editor } = await s.open({
      version: 1,
      nodes: [{ id: 'p', x: 0, y: 0, locked: true }],
      edges: [],
    });
    expect(editor.perform({ type: 'command', name: 'autoLayout' })).toBe(false);
    expect(editor.isBusy()).toBe(false);
  });
});

describe('laying the selection out again', () => {
  it('lays out only the selection, where it was, and moves nothing else', async () => {
    const { store, editor } = await s.open(DOC);
    const others = ['a', 'b', 'e', 'f'].map(id => box(editor, id));
    const routes = editor
      .getGeometry()
      ?.edges.filter(e => e.id === 'ab' || e.id === 'ef');
    store.select(['g']);
    const frame = editor.getGeometry()?.groups.find(f => f.id === 'g') as Rect;
    await layOut(store, editor, 'autoLayoutSelection', { direction: 'LR' });
    expect(['a', 'b', 'e', 'f'].map(id => box(editor, id))).toEqual(others);
    // The edge between two nodes that stayed keeps its route.
    expect(
      editor.getGeometry()?.edges.filter(e => e.id === 'ab' || e.id === 'ef')
    ).toEqual(routes);
    const c = box(editor, 'c') as Rect;
    const d = box(editor, 'd') as Rect;
    expect(c.x + c.w <= d.x).toBe(true);
    expect(c.y).toBe(d.y);
    // Centred where the frame's members were.
    const now = editor.getGeometry()?.groups.find(f => f.id === 'g') as Rect;
    expect(Math.abs(now.x + now.w / 2 - (frame.x + frame.w / 2))).toBeLessThan(
      2
    );
    // The direction is the diagram's, which a selection leaves alone.
    expect(store.getState().doc.direction).toBeUndefined();
    store.undo();
    expect(store.getState().doc).toEqual(DOC);
  });

  it('needs two nodes free to move', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a', 'e']);
    expect(
      editor.perform({ type: 'command', name: 'autoLayoutSelection' })
    ).toBe(false);
    expect(editor.isBusy()).toBe(false);
  });
});
