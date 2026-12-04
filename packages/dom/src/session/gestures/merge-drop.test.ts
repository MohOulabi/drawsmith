// @vitest-environment happy-dom
import type { DiagramDoc, DiagramEdge, Point, Rect } from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';

const { open, drag, pointer, runFrames, svg } = setUpSessions();

/** Two boxes on the left, each with a line into the box on the right. */
function docWith(
  at: Partial<DiagramEdge>,
  bt: Partial<DiagramEdge> = {}
): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
      { id: 'b', label: 'B', x: 0, y: 240, w: 120, h: 60 },
      { id: 'c', label: 'C', x: 600, y: 120, w: 120, h: 60 },
      { id: 't', label: 'T', x: 300, y: 120, w: 160, h: 60 },
    ],
    edges: [
      { id: 'at', from: 'a', to: 't', ...at },
      { id: 'bt', from: 'b', to: 't', ...bt },
    ],
  };
}

function box(editor: EditorSession, id: string): Rect {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function endOf(editor: EditorSession, id: string, end: 'from' | 'to'): Point {
  const p = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
  if (!p || p.length < 2) throw new Error(`no route for ${id}`);
  return (end === 'from' ? p[0] : p.at(-1)) as Point;
}

function edge(doc: DiagramDoc, id: string): DiagramEdge {
  const e = doc.edges.find(x => x.id === id);
  if (!e) throw new Error(`no edge ${id}`);
  return e;
}

/** Drags the `to` end of `bt` to `to`, held, and reads the overlay. */
async function hold(
  editor: EditorSession,
  store: { select(ids: string[]): void },
  to: Point,
  init: PointerEventInit = {},
  mod = false
) {
  store.select(['bt']);
  runFrames();
  drag(editor, endOf(editor, 'bt', 'to'), to, { release: false, init, mod });
  return editor.getOverlay();
}

function release(editor: EditorSession, at: Point, init = {}): void {
  pointer(editor, window, 'pointerup', at, init);
  runFrames();
}

/** A point `d` screen pixels outside `p` on `side` of a box, at zoom 1. */
function off(p: Point, side: 'top' | 'left', d: number): Point {
  return side === 'top' ? { x: p.x, y: p.y - d } : { x: p.x - d, y: p.y };
}

describe('dropping an end on the end of another line', () => {
  it('does nothing new without mergeOnDrop', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 })
    );
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, target);
    expect(o.connect?.merge).toBeUndefined();
    expect(o.connect?.moved).toBeUndefined();
    release(editor, target);
    // Today's slide along the end's own node.
    const e = edge(store.getState().doc, 'bt');
    expect(e.toPort).toBe('left');
    expect(edge(store.getState().doc, 'at')).toEqual(
      docWith({ toPort: 'left', toAt: 0.3 }).edges[0]
    );
  });

  it('takes a side and a place as they are', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 }),
      { mergeOnDrop: true }
    );
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, off(target, 'left', 5));
    expect(o.connect?.merge).toMatchObject({
      x: target.x,
      y: target.y,
    });
    expect(o.connect?.slide).toBeNull();
    expect(o.hint?.text).toBe(o.connect?.merge?.text);
    release(editor, off(target, 'left', 5));
    const e = edge(store.getState().doc, 'bt');
    expect(e).toMatchObject({ toPort: 'left', toAt: 0.3 });
    expect(edge(store.getState().doc, 'at')).toEqual(
      docWith({ toPort: 'left', toAt: 0.3 }).edges[0]
    );
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('takes a named port as it is', async () => {
    const plug = {
      name: 'custom:plug',
      size: { w: 160, h: 60 },
      outline: (w: number, h: number) => `M0,0 H${w} V${h} H0 Z`,
      ports: [{ name: 'plug', x: 1, y: 0.5, dir: 'right' as const }],
    };
    const doc = docWith({ toPort: 'plug' });
    doc.nodes[3] = {
      ...(doc.nodes[3] as DiagramDoc['nodes'][0]),
      shape: 'custom:plug',
    };
    const { store, editor } = await open(doc, {
      mergeOnDrop: true,
      shapes: [plug],
    });
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, { x: target.x + 5, y: target.y });
    expect(o.connect?.merge).toBeTruthy();
    release(editor, { x: target.x + 5, y: target.y });
    const e = edge(store.getState().doc, 'bt');
    expect(e.toPort).toBe('plug');
    expect(e.toAt).toBeUndefined();
  });

  it('says how many lines like arrows merge with', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 }),
      { mergeOnDrop: true }
    );
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, off(target, 'left', 5));
    expect(o.connect?.merge).toMatchObject({ merges: true, count: 1 });
    expect(o.hint?.text).toBe('Merges with 1 line');
    release(editor, off(target, 'left', 5));
  });

  it('gives an automatic end the middle of the side it is drawn on, as one step', async () => {
    const { store, editor } = await open(docWith({}), { mergeOnDrop: true });
    const target = endOf(editor, 'at', 'to');
    const t = box(editor, 't');
    const side = target.x === t.x ? 'left' : 'top';
    const o = await hold(editor, store, off(target, side, 4));
    expect(o.connect?.merge).toBeTruthy();
    // The line dropped on moves to the middle, and is previewed.
    expect(o.connect?.moved?.length).toBeGreaterThan(0);
    release(editor, off(target, side, 4));
    const doc = store.getState().doc;
    expect(edge(doc, 'bt')).toMatchObject({ toPort: side, toAt: 0.5 });
    expect(edge(doc, 'at')).toMatchObject({ toPort: side, toAt: 0.5 });
    expect(store.getState().history.undo).toHaveLength(1);
    store.undo();
    expect(store.getState().doc).toEqual(docWith({}));
    store.redo();
    expect(edge(store.getState().doc, 'at')).toMatchObject({ toAt: 0.5 });
  });

  it('keeps a side with no place where like lines merge there by themselves', async () => {
    // Tails: no head at the box, a head at the other end.
    const tail = { toPort: 'left', toHead: 'none', fromHead: 'solid' } as const;
    const { store, editor } = await open(
      docWith(tail, { ...tail, toPort: 'top' }),
      { mergeOnDrop: true }
    );
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, off(target, 'left', 5));
    expect(o.connect?.merge).toMatchObject({ merges: true, count: 1 });
    expect(o.connect?.merge?.text).toBe('Merges with 1 line');
    release(editor, off(target, 'left', 5));
    const doc = store.getState().doc;
    expect(edge(doc, 'bt').toPort).toBe('left');
    expect(edge(doc, 'bt').toAt).toBeUndefined();
    expect(edge(doc, 'at').toAt).toBeUndefined();
  });

  it('puts arrowheads on a side with no place at its middle', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left' }, { toPort: 'top' }),
      { mergeOnDrop: true }
    );
    const target = endOf(editor, 'at', 'to');
    await hold(editor, store, off(target, 'left', 5));
    release(editor, off(target, 'left', 5));
    const doc = store.getState().doc;
    expect(edge(doc, 'bt')).toMatchObject({ toPort: 'left', toAt: 0.5 });
    expect(edge(doc, 'at')).toMatchObject({ toPort: 'left', toAt: 0.5 });
  });

  it('puts unlike lines on the point and says why they do not merge', async () => {
    const tail = { toHead: 'none', fromHead: 'solid' } as const;
    const { store, editor } = await open(
      docWith(
        { ...tail, toPort: 'left', toAt: 0.3 },
        { ...tail, dash: true, toPort: 'top' }
      ),
      { mergeOnDrop: true }
    );
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, off(target, 'left', 5));
    expect(o.connect?.merge).toMatchObject({ merges: false, count: 1 });
    expect(o.connect?.merge?.text).toBe(
      'Same point. Not merged: the dash differs.'
    );
    release(editor, off(target, 'left', 5));
    expect(edge(store.getState().doc, 'bt')).toMatchObject({
      toPort: 'left',
      toAt: 0.3,
    });
  });

  it('draws a new line to the point', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'right', toAt: 0.25 }),
      { mergeOnDrop: true }
    );
    store.select(['c']);
    runFrames();
    const c = box(editor, 'c');
    // From C's left connection point, 20 px out.
    const from = { x: c.x - 20, y: c.y + c.h / 2 };
    const target = endOf(editor, 'at', 'to');
    drag(editor, from, { x: target.x + 5, y: target.y });
    const made = store
      .getState()
      .doc.edges.find(e => e.id !== 'at' && e.id !== 'bt');
    expect(made).toMatchObject({
      from: 'c',
      to: 't',
      toPort: 'right',
      toAt: 0.25,
    });
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('is not offered deep inside a node, nor with Cmd or Ctrl', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.5 }),
      { mergeOnDrop: true }
    );
    const target = endOf(editor, 'at', 'to');
    // 10 px inside a box 60 high is past a quarter of nothing: 10 < 12
    // and 10 < 15, so it is still the point; 14 px is the body.
    let o = await hold(editor, store, { x: target.x + 10, y: target.y });
    expect(o.connect?.merge).toBeTruthy();
    release(editor, { x: target.x + 10, y: target.y });
    store.undo();
    o = await hold(editor, store, { x: target.x + 14, y: target.y + 1 });
    expect(o.connect?.merge).toBeUndefined();
    release(editor, { x: target.x + 14, y: target.y + 1 });
    store.undo();
    o = await hold(editor, store, off(target, 'left', 3), {}, true);
    expect(o.connect?.merge).toBeUndefined();
    release(editor, off(target, 'left', 3), { ctrlKey: true });
  });

  it('keeps the body free at low zoom', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.5 }),
      { mergeOnDrop: true }
    );
    editor.viewport.set({ x: 0, y: 0, zoom: 0.25 });
    runFrames();
    const target = endOf(editor, 'at', 'to');
    const t = box(editor, 't');
    // 30 canvas units in is under 12 screen pixels (48 units) but past a
    // quarter of the box's height (15).
    const o = await hold(editor, store, { x: target.x + 30, y: t.y + 40 });
    expect(o.connect?.merge).toBeUndefined();
    release(editor, { x: target.x + 30, y: t.y + 40 });
  });

  it('a connection point wins a tie, and for a finger', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'top', toAt: 0.5 }),
      { mergeOnDrop: true }
    );
    editor.viewport.set({ x: 0, y: 0, zoom: 1 });
    runFrames();
    const target = endOf(editor, 'at', 'to');
    // The top point is 20 px above the merge point: 9 px up is nearer
    // the merge point, 10 px is a tie.
    let o = await hold(editor, store, off(target, 'top', 9));
    expect(o.connect?.merge).toBeTruthy();
    release(editor, off(target, 'top', 9));
    store.undo();
    o = await hold(editor, store, off(target, 'top', 10));
    expect(o.connect?.merge).toBeUndefined();
    release(editor, off(target, 'top', 10));
    expect(edge(store.getState().doc, 'bt')).toMatchObject({ toPort: 'top' });
    expect(edge(store.getState().doc, 'bt').toAt).toBeUndefined();
    store.undo();
    const touch = { pointerType: 'touch', pointerId: 7 } as const;
    o = await hold(editor, store, off(target, 'top', 9), touch);
    expect(o.connect?.merge).toBeUndefined();
    release(editor, off(target, 'top', 9), touch);
  });

  it('lands on a locked line with a stated place, never on one without', async () => {
    const opened = await open(
      docWith({ toPort: 'left', toAt: 0.4, locked: true }),
      { mergeOnDrop: true }
    );
    let target = endOf(opened.editor, 'at', 'to');
    let o = await hold(opened.editor, opened.store, off(target, 'left', 5));
    expect(o.connect?.merge).toBeTruthy();
    release(opened.editor, off(target, 'left', 5));
    expect(edge(opened.store.getState().doc, 'bt').toAt).toBe(0.4);
    opened.editor.destroy();

    const again = await open(docWith({ locked: true }), { mergeOnDrop: true });
    target = endOf(again.editor, 'at', 'to');
    const t = box(again.editor, 't');
    const side = target.x === t.x ? 'left' : 'top';
    o = await hold(again.editor, again.store, off(target, side, 4));
    expect(o.connect?.merge).toBeUndefined();
    release(again.editor, off(target, side, 4));
  });

  it('asks canConnect about the point', async () => {
    const canConnect: CanConnect = q =>
      q.to.id === 't' && q.to.port === 'left'
        ? { allowed: false, reason: 'not on the left' }
        : true;
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 }),
      { mergeOnDrop: true, canConnect }
    );
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, off(target, 'left', 5));
    expect(o.connect?.merge).toBeUndefined();
    release(editor, off(target, 'left', 5));
    expect(edge(store.getState().doc, 'bt').toAt).not.toBe(0.3);
  });

  it('shows the ring and words at zoom 4', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 }),
      { mergeOnDrop: true }
    );
    editor.viewport.set({ x: 0, y: 0, zoom: 4 });
    runFrames();
    const target = endOf(editor, 'at', 'to');
    const o = await hold(editor, store, { x: target.x - 2, y: target.y });
    expect(o.connect?.merge).toBeTruthy();
    release(editor, { x: target.x - 2, y: target.y });
    expect(edge(store.getState().doc, 'bt')).toMatchObject({
      toPort: 'left',
      toAt: 0.3,
    });
    expect(svg()).toBeTruthy();
  });
});
