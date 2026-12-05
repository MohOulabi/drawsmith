// @vitest-environment happy-dom
import type { DiagramDoc, EdgePath, Rect } from '@drawsmith/core';
import { addChild, type DiagramStore } from '@drawsmith/core/edit';
import * as layout from '@drawsmith/core/layout';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();

/* A free canvas with a small flowchart, a mind map region and a sequence
   region, and lines from the flowchart into both. Nothing has a place. */
const MIXED: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start' },
    { id: 'b', label: 'Check' },
    { id: 'c', label: 'End' },
    { id: 'root', label: 'Plan', group: 'map' },
    { id: 't1', label: 'Goals', group: 'map' },
    { id: 't2', label: 'People', group: 'map' },
    { id: 't3', label: 'This year', group: 'map' },
    { id: 't4', label: 'Next year', group: 'map' },
    { id: 'p', label: 'Client', shape: 'lifeline', group: 'seq' },
    { id: 'q', label: 'Server', shape: 'lifeline', group: 'seq' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'r1', from: 'root', to: 't1' },
    { id: 'r2', from: 'root', to: 't2' },
    { id: 'r3', from: 't1', to: 't3' },
    { id: 'r4', from: 't1', to: 't4' },
    { id: 'pq', from: 'p', to: 'q', variant: 'message', label: 'ask' },
    { id: 'qp', from: 'q', to: 'p', variant: 'message', label: 'answer' },
    { id: 'c-root', from: 'c', to: 'root' },
    { id: 'a-p', from: 'a', to: 'p' },
  ],
  groups: [
    { id: 'map', frame: false, layout: { name: 'radial' } },
    { id: 'seq', frame: false, layout: { name: 'sequence' } },
  ],
};

const OWN = ['r1', 'r2', 'r3', 'r4', 'pq', 'qp'];
const CANVAS = ['ab', 'bc', 'c-root', 'a-p'];

function box(editor: EditorSession, id: string): Rect {
  const g = editor.getGeometry();
  const b =
    g?.nodes.find(n => n.id === id) ??
    g?.groups.find(n => n.id === id) ??
    g?.regions?.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

function path(editor: EditorSession, id: string): EdgePath {
  const p = editor.getGeometry()?.edges.find(e => e.id === id);
  if (!p) throw new Error(`no line ${id}`);
  return p;
}

function group(store: DiagramStore, id: string) {
  return store.getState().doc.groups?.find(g => g.id === id);
}

function node(store: DiagramStore, id: string) {
  return store.getState().doc.nodes.find(n => n.id === id);
}

/** Whether a line is drawn with square corners only. */
function square(p: EdgePath): boolean {
  return p.points.every(
    (q, i) =>
      i === 0 ||
      q.x === (p.points[i - 1] as typeof q).x ||
      q.y === (p.points[i - 1] as typeof q).y
  );
}

describe('a document with regions on a free canvas', () => {
  it('places the canvas, gives each region its bounds and its members none', async () => {
    const { store, editor } = await sessions.open(MIXED);
    expect(store.getState().canUndo).toBe(false);
    for (const id of ['a', 'b', 'c']) expect(node(store, id)?.x).toBeDefined();
    for (const id of ['root', 't1', 't2', 'p', 'q'])
      expect(node(store, id)?.x).toBeUndefined();
    const regions = editor.getGeometry()?.regions ?? [];
    for (const id of ['map', 'seq']) {
      const g = group(store, id);
      const r = regions.find(b => b.id === id);
      expect(r).toBeDefined();
      expect(g).toMatchObject({
        x: Math.round(r?.origin.x ?? Number.NaN),
        y: Math.round(r?.origin.y ?? Number.NaN),
        w: Math.round(r?.w ?? Number.NaN),
        h: Math.round(r?.h ?? Number.NaN),
      });
    }
    // A mind map's frame starts at its root's centre.
    const root = box(editor, 'root');
    expect(group(store, 'map')?.x).toBe(Math.round(root.x + root.w / 2));
  });

  it('draws the second time where it drew the first', async () => {
    const { store, editor } = await sessions.open(MIXED);
    const ids = ['root', 't1', 't3', 'p', 'q', 'a', 'map', 'seq'];
    const before = new Map(ids.map(id => [id, box(editor, id)]));
    const was = store.getState().doc;
    // A change from outside draws the document again.
    store.apply([{ op: 'update', id: 'c', set: { label: 'Done' } }]);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    await vi.waitFor(() =>
      expect(editor.getScene()?.items.some(i => i.id === 'c')).toBe(true)
    );
    sessions.runFrames();
    for (const id of ids) expect(box(editor, id), id).toEqual(before.get(id));
    // Nothing more was written than the change itself.
    expect(store.getState().doc.groups).toEqual(was.groups);
  });

  it('ignores a place a member stores', async () => {
    const { store, editor } = await sessions.open(MIXED);
    const was = box(editor, 't1');
    store.apply([{ op: 'update', id: 't1', set: { x: 2000, y: 2000 } }]);
    sessions.runFrames();
    await vi.waitFor(() => expect(node(store, 't1')?.x).toBe(2000));
    sessions.runFrames();
    expect(box(editor, 't1')).toEqual(was);
  });

  it('adds a topic without routing the canvas or squaring the branches', async () => {
    const { store, editor } = await sessions.open(MIXED);
    const kept = new Map(CANVAS.map(id => [id, path(editor, id)]));
    const spy = vi.spyOn(layout, 'layoutDoc');
    expect(square(path(editor, 'r3'))).toBe(false);
    store.select(['t1']);
    sessions.key('Tab');
    await vi.waitFor(() =>
      expect(editor.getGeometry()?.nodes.length).toBe(MIXED.nodes.length + 1)
    );
    sessions.runFrames();
    const added = store.getState().selection[0] as string;
    expect(node(store, added)).toMatchObject({ group: 'map' });
    expect(node(store, added)?.x).toBeUndefined();
    // Layout was asked for the boxes and the regions' own lines only.
    expect(spy.mock.calls.at(-1)?.[2]).toMatchObject({ routes: 'none' });
    for (const id of ['ab', 'bc'])
      expect(path(editor, id)).toEqual(kept.get(id));
    for (const id of ['r3', 'r4'])
      expect(square(path(editor, id)), `${id} is curved`).toBe(false);
    const line = store.getState().doc.edges.find(e => e.to === added);
    expect(square(path(editor, line?.id as string))).toBe(false);
  });

  it('keeps the branches curved after a free node moves', async () => {
    const { store, editor } = await sessions.open(MIXED);
    const branches = new Map(OWN.map(id => [id, path(editor, id)]));
    store.select(['a']);
    sessions.key('ArrowRight');
    sessions.runFrames();
    await vi.waitFor(() => expect(node(store, 'a')?.x).not.toBe(undefined));
    sessions.runFrames();
    for (const id of OWN) expect(path(editor, id)).toEqual(branches.get(id));
  });

  it('gives a topic no handles, a lifeline its header and tail handles, a free node its own', async () => {
    const { store, editor } = await sessions.open(MIXED);
    store.select(['t1']);
    sessions.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    store.select(['p']);
    sessions.runFrames();
    expect(editor.getOverlay().handles.map(h => h.handle)).toEqual([
      'se',
      'sw',
      'e',
      's',
      'w',
      'tail',
    ]);
    store.select(['a']);
    sessions.runFrames();
    expect(editor.getOverlay().handles.length).toBeGreaterThan(0);
  });

  it('adds a topic by command to the map it is under', async () => {
    const { store } = await sessions.open(MIXED);
    const out = store.run(addChild, { id: 'root' });
    expect(out.ok).toBe(true);
    const id = store.getState().selection[0] as string;
    expect(node(store, id)?.group).toBe('map');
  });

  it('moves a region by its origin with what it holds, and undoes it', async () => {
    const { store, editor } = await sessions.open(MIXED);
    const inside = ['root', 't1', 't3'];
    const was = new Map(inside.map(id => [id, box(editor, id)]));
    const lines = new Map(['r1', 'r3'].map(id => [id, path(editor, id)]));
    const flow = path(editor, 'ab');
    const origin = group(store, 'map');
    store.select(['map']);
    for (let i = 0; i < 3; i++) {
      sessions.key('ArrowRight');
      sessions.key('ArrowRight', {}, false);
    }
    sessions.runFrames();
    await vi.waitFor(() =>
      expect(group(store, 'map')?.x).toBe((origin?.x ?? 0) + 3)
    );
    sessions.runFrames();
    const moved = (id: string, by: number) => {
      const b = was.get(id) as Rect;
      return { ...b, x: b.x + by };
    };
    const shifted = (p: EdgePath, by: number) =>
      p.points.map(q => ({ x: q.x + by, y: q.y }));
    const at = (by: number) => {
      for (const id of inside)
        expect(box(editor, id), id).toEqual(moved(id, by));
      for (const [id, p] of lines)
        expect(path(editor, id).points, id).toEqual(shifted(p, by));
      expect(path(editor, 'ab')).toEqual(flow);
      for (const id of inside) expect(node(store, id)?.x).toBeUndefined();
    };
    at(3);
    expect(group(store, 'map')?.w).toBe(origin?.w);
    expect(store.undo()).toBe(true);
    await vi.waitFor(() =>
      expect(box(editor, 'root')).toEqual(moved('root', 0))
    );
    sessions.runFrames();
    at(0);
    expect(store.redo()).toBe(true);
    await vi.waitFor(() =>
      expect(box(editor, 'root')).toEqual(moved('root', 3))
    );
    sessions.runFrames();
    at(3);
  });

  it('undoes a region move without drawing again where lines are not routed', async () => {
    const { store, editor } = await sessions.open(MIXED, { routeLimit: 1 });
    const was = box(editor, 'root');
    const origin = group(store, 'map');
    store.select(['map']);
    sessions.key('ArrowDown');
    sessions.key('ArrowDown', {}, false);
    sessions.runFrames();
    await vi.waitFor(() =>
      expect(group(store, 'map')?.y).toBe((origin?.y ?? 0) + 1)
    );
    sessions.runFrames();
    expect(box(editor, 'root')).toEqual({ ...was, y: was.y + 1 });
    const spy = vi.spyOn(layout, 'layoutDoc');
    expect(store.undo()).toBe(true);
    sessions.runFrames();
    expect(box(editor, 'root')).toEqual(was);
    expect(store.redo()).toBe(true);
    sessions.runFrames();
    expect(box(editor, 'root')).toEqual({ ...was, y: was.y + 1 });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('a copy of a topic in a mind map region', () => {
  /** The children of `id`, in line order. */
  const kids = (store: DiagramStore, id: string) =>
    store
      .getState()
      .doc.edges.filter(e => e.from === id && e.variant !== 'message')
      .map(e => e.to);

  /** Waits until `id` is drawn, and gives its box. */
  async function drawn(editor: EditorSession, id: string): Promise<Rect> {
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(editor.getGeometry()?.nodes.some(n => n.id === id)).toBe(true);
    });
    sessions.runFrames();
    return box(editor, id);
  }

  it('lands as the next sibling, inside the map, selected and editable', async () => {
    const { store, editor } = await sessions.open(MIXED);
    store.select(['t3']);
    sessions.key('d', { metaKey: true });
    sessions.key('d', { ctrlKey: true });
    const copy = store.getState().selection[0] as string;
    expect(copy).not.toBe('t3');
    expect(kids(store, 't1')).toEqual(['t3', copy, 't4']);
    expect(node(store, copy)).toMatchObject({
      label: 'This year',
      group: 'map',
    });
    const b = await drawn(editor, copy);
    const map = box(editor, 'map');
    expect(b.x).toBeGreaterThanOrEqual(map.x);
    expect(b.x + b.w).toBeLessThanOrEqual(map.x + map.w);
    expect(b.y + b.h).toBeLessThanOrEqual(map.y + map.h);
    // It is drawn beside its source, on the same side of the root.
    expect(b.x).toBe(box(editor, 't3').x);
    sessions.key('F2');
    expect(editor.getOverlay().field?.id).toBe(copy);
  });

  it('of the root is a child of the root', async () => {
    const { store, editor } = await sessions.open(MIXED);
    store.select(['root']);
    sessions.key('d', { metaKey: true });
    sessions.key('d', { ctrlKey: true });
    const copy = store.getState().selection[0] as string;
    expect(kids(store, 'root')).toEqual(['t1', 't2', copy]);
    await drawn(editor, copy);
  });

  it('is made by an Alt drag onto another topic, which leaves the topic', async () => {
    const { store, editor } = await sessions.open(MIXED);
    const from = box(editor, 't2');
    const onto = box(editor, 't3');
    sessions.drag(
      editor,
      { x: from.x + from.w / 2, y: from.y + from.h / 2 },
      { x: onto.x + onto.w / 2, y: onto.y + onto.h / 2 },
      { init: { altKey: true } }
    );
    const copy = store.getState().selection[0] as string;
    expect(copy).not.toBe('t2');
    expect(kids(store, 'root')).toEqual(['t1', 't2']);
    expect(kids(store, 't3')).toEqual([copy]);
    expect(node(store, copy)).toMatchObject({ label: 'People', group: 'map' });
    await drawn(editor, copy);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes.length).toBe(MIXED.nodes.length);
  });
});
