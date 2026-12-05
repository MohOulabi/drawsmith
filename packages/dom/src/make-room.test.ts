// @vitest-environment happy-dom
import type { DiagramDoc, DiagramNode, Rect } from '@drawsmith/core';
import {
  addChild,
  addNode,
  addRow,
  type DiagramStore,
  relabel,
  resize,
} from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { makeRoom } from './make-room';
import type { EditorExtension, EditorSession } from './session';
import { type Sessions, setUpSessions } from './session/test-session';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Short', x: 0, y: 0 },
    { id: 'b', label: 'Below', x: 0, y: 120 },
    { id: 'c', label: 'Further', x: 0, y: 240 },
    { id: 'side', label: 'Beside', x: 400, y: 120 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const ON: readonly EditorExtension[] = [makeRoom];
const LONG = 'A label\nthat runs\nover four\nlines';

const nodeOf = (store: DiagramStore, id: string): DiagramNode =>
  store.getState().doc.nodes.find(n => n.id === id) as DiagramNode;

/** Waits for the store's document to stop changing. */
async function settled(s: Sessions, store: DiagramStore): Promise<void> {
  let was = -1;
  await vi.waitFor(async () => {
    s.runFrames();
    await Promise.resolve();
    const now = store.getState().version;
    const same = now === was;
    was = now;
    expect(same).toBe(true);
  });
}

describe('makeRoom', () => {
  const s = setUpSessions();

  it('moves what is below a relabelled node down, in the same undo step', async () => {
    const { store, editor } = await s.open(DOC, { extensions: ON });
    const before = store.getState().doc;
    const steps = store.getState().history.undo.length;
    store.run(relabel, { id: 'a', label: LONG });
    await settled(s, store);
    const grew = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    expect(grew?.h).toBeGreaterThan(60);
    const by = nodeOf(store, 'b').y as number;
    expect(by).toBeGreaterThan(120);
    expect(nodeOf(store, 'c').y).toBe(240 + (by - 120));
    expect(nodeOf(store, 'side').y).toBe(120);
    expect(store.getState().history.undo.length).toBe(steps + 1);
    store.undo();
    expect(store.getState().doc).toEqual(before);
  });

  it('keeps the gap a shape below had', async () => {
    const { store, editor } = await s.open(DOC, { extensions: ON });
    const box = (id: string) =>
      editor.getGeometry()?.nodes.find(n => n.id === id);
    const gap =
      (box('b')?.y as number) - ((box('a')?.y ?? 0) + (box('a')?.h ?? 0));
    store.run(relabel, { id: 'a', label: LONG });
    await settled(s, store);
    const now =
      (box('b')?.y as number) - ((box('a')?.y ?? 0) + (box('a')?.h ?? 0));
    expect(now).toBeGreaterThanOrEqual(gap);
    expect(now - gap).toBeLessThan(1);
  });

  it('makes room after an edit typed in the canvas field', async () => {
    const { store, editor } = await s.open(DOC, { extensions: ON });
    const before = store.getState().doc;
    store.select(['a']);
    s.key('Enter');
    s.runFrames();
    expect(editor.getOverlay().field).not.toBeNull();
    editor.field({ type: 'input', value: LONG });
    s.runFrames();
    editor.field({
      type: 'key',
      key: 'Enter',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    await settled(s, store);
    expect(nodeOf(store, 'a').label).toBe(LONG);
    expect(nodeOf(store, 'b').y).toBeGreaterThan(120);
    expect(nodeOf(store, 'side').y).toBe(120);
    store.undo();
    expect(store.getState().doc).toEqual(before);
  });

  it('makes room for a row added to a table', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 't', label: 'Orders', x: 0, y: 0, compartments: [['id']] },
        { id: 'b', label: 'Below', x: 0, y: 200 },
      ],
      edges: [],
    };
    const { store } = await s.open(doc, { extensions: ON });
    store.run(addRow, { id: 't', compartment: 0, row: 0 });
    await settled(s, store);
    expect(nodeOf(store, 't').compartments?.[0]).toHaveLength(2);
    expect(nodeOf(store, 'b').y).toBeGreaterThan(200);
  });

  it('moves nothing without the extension', async () => {
    const { store } = await s.open(DOC);
    store.run(relabel, { id: 'a', label: LONG });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBe(120);
    expect(nodeOf(store, 'c').y).toBe(240);
  });

  it('moves nothing back when the label gets shorter', async () => {
    const { store } = await s.open(DOC, { extensions: ON });
    store.run(relabel, { id: 'a', label: LONG });
    await settled(s, store);
    const moved = nodeOf(store, 'b').y;
    store.run(relabel, { id: 'a', label: 'Short' });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBe(moved);
  });

  it('moves nothing for a node made taller by a resize', async () => {
    const { store } = await s.open(DOC, { extensions: ON });
    store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 120, h: 110 } });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBe(120);
  });

  it('moves nothing for an edit the host makes', async () => {
    const { store } = await s.open(DOC, { extensions: ON });
    store.run(relabel, { id: 'a', label: LONG }, { source: 'host' });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBe(120);
  });

  it('leaves a locked node and what is behind it', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    };
    const { store } = await s.open(doc, { extensions: ON });
    store.run(relabel, { id: 'a', label: LONG });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBe(120);
    expect(nodeOf(store, 'c').y).toBe(240);
  });

  it('stops when taken off', async () => {
    const { store, editor } = await s.open(DOC, { extensions: ON });
    editor.setDefinitions({ extensions: [] });
    store.run(relabel, { id: 'a', label: LONG });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBe(120);
  });
  /* A mind map region on a free canvas, with shapes placed round it once
     it is drawn. */
  const MAP: DiagramDoc = {
    version: 1,
    kind: 'free',
    nodes: [
      { id: 'root', label: 'Plan', group: 'map' },
      { id: 't1', label: 'Goals', group: 'map' },
      { id: 't2', label: 'People', group: 'map' },
      { id: 'east', label: 'East', x: 2000, y: 0 },
      { id: 'south', label: 'South', x: 0, y: 2000 },
      { id: 'west', label: 'West', x: -2000, y: 0 },
      { id: 'corner', label: 'Corner', x: -9000, y: 9000 },
    ],
    edges: [
      { id: 'r1', from: 'root', to: 't1' },
      { id: 'r2', from: 'root', to: 't2' },
    ],
    groups: [{ id: 'map', frame: false, layout: { name: 'radial' } }],
  };

  const regionBox = (editor: EditorSession, id: string): Rect => {
    const r = editor.getGeometry()?.regions?.find(b => b.id === id);
    if (!r) throw new Error(`no region ${id}`);
    return { x: r.x, y: r.y, w: r.w, h: r.h };
  };
  const nodeBox = (editor: EditorSession, id: string): Rect => {
    const b = editor.getGeometry()?.nodes.find(n => n.id === id);
    if (!b) throw new Error(`no node ${id}`);
    return { x: b.x, y: b.y, w: b.w, h: b.h };
  };

  /** Opens `doc` and places `east`, `south` and `west` 40 units from the
   *  region's sides, level with its middle, as a host would. */
  async function openPlaced(doc: DiagramDoc, extensions = ON) {
    const opened = await s.open(doc, { extensions });
    const { store, editor } = opened;
    await settled(s, store);
    const r = regionBox(editor, 'map');
    const cy = Math.round(r.y + r.h / 2 - 20);
    const cx = Math.round(r.x + r.w / 2 - 50);
    store.apply(
      [
        {
          op: 'update',
          id: 'east',
          set: { x: Math.ceil(r.x + r.w) + 40, y: cy },
        },
        {
          op: 'update',
          id: 'south',
          set: { x: cx, y: Math.ceil(r.y + r.h) + 40 },
        },
        { op: 'update', id: 'west', set: { x: Math.floor(r.x) - 140, y: cy } },
      ],
      { merge: true }
    );
    await settled(s, store);
    return opened;
  }

  it('pushes away what lies on each side a mind map region grew on', async () => {
    const { store, editor } = await openPlaced(MAP);
    const was = regionBox(editor, 'map');
    const gaps = () => {
      const r = regionBox(editor, 'map');
      return {
        east: nodeBox(editor, 'east').x - (r.x + r.w),
        south: nodeBox(editor, 'south').y - (r.y + r.h),
        west: r.x - (nodeBox(editor, 'west').x + nodeBox(editor, 'west').w),
      };
    };
    const before = gaps();
    const doc = store.getState().doc;
    const steps = store.getState().history.undo.length;
    for (const label of ['A long topic', 'Another long topic', 'And one more'])
      store.run(addChild, { id: 't1', node: { label } });
    for (const label of ['A long topic', 'Another one'])
      store.run(addChild, { id: 't2', node: { label } });
    await settled(s, store);
    const now = regionBox(editor, 'map');
    expect(now.w).toBeGreaterThan(was.w);
    expect(now.h).toBeGreaterThan(was.h);
    const after = gaps();
    for (const side of ['east', 'south', 'west'] as const) {
      expect(after[side]).toBeGreaterThanOrEqual(before[side] - 0.01);
      expect(after[side] - before[side]).toBeLessThan(1);
    }
    // The root stays where it was put, and the corner beyond both sides
    // stays too.
    const map = store.getState().doc.groups?.find(g => g.id === 'map');
    const had = doc.groups?.find(g => g.id === 'map');
    expect([map?.x, map?.y]).toEqual([had?.x, had?.y]);
    expect(nodeOf(store, 'corner')).toMatchObject({ x: -9000, y: 9000 });
    // Each edit is one step, its room in it.
    expect(store.getState().history.undo.length).toBe(steps + 5);
    for (let i = 0; i < 5; i++) store.undo();
    await settled(s, store);
    expect(store.getState().doc.nodes).toEqual(doc.nodes);
  });

  it('moves nothing beside a region that grew without the extension', async () => {
    const { store } = await openPlaced(MAP, []);
    const east = nodeOf(store, 'east').x;
    store.run(addChild, { id: 't1', node: { label: 'A long topic' } });
    store.run(addChild, { id: 't1', node: { label: 'Another long topic' } });
    await settled(s, store);
    expect(nodeOf(store, 'east').x).toBe(east);
  });

  it('moves nothing when a region is moved, or grows by the host’s edit', async () => {
    const { store } = await openPlaced(MAP);
    const map = store.getState().doc.groups?.find(g => g.id === 'map');
    const east = nodeOf(store, 'east').x;
    store.run(
      addChild,
      { id: 't1', node: { label: 'A long topic' } },
      { source: 'host' }
    );
    await settled(s, store);
    expect(nodeOf(store, 'east').x).toBe(east);
    store.apply([{ op: 'update', id: 'map', set: { x: (map?.x ?? 0) + 30 } }], {
      source: 'user',
    });
    await settled(s, store);
    expect(nodeOf(store, 'east').x).toBe(east);
  });

  it('pushes what lies beside a sequence region a participant was added to', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'free',
      nodes: [
        { id: 'p', label: 'Client', shape: 'lifeline', group: 'map' },
        { id: 'q', label: 'Server', shape: 'lifeline', group: 'map' },
        { id: 'east', label: 'East', x: 2000, y: 0 },
        { id: 'south', label: 'South', x: 0, y: 2000 },
        { id: 'west', label: 'West', x: -2000, y: 0 },
      ],
      edges: [
        { id: 'pq', from: 'p', to: 'q', variant: 'message', label: 'ask' },
      ],
      groups: [{ id: 'map', frame: false, layout: { name: 'sequence' } }],
    };
    const { store, editor } = await openPlaced(doc);
    const r = regionBox(editor, 'map');
    const gap = nodeBox(editor, 'east').x - (r.x + r.w);
    const west = nodeOf(store, 'west').x;
    store.run(addNode, {
      node: { label: 'Store', shape: 'lifeline', group: 'map' },
    });
    await settled(s, store);
    const now = regionBox(editor, 'map');
    expect(now.w).toBeGreaterThan(r.w);
    const after = nodeBox(editor, 'east').x - (now.x + now.w);
    expect(after).toBeGreaterThanOrEqual(gap - 0.01);
    expect(after - gap).toBeLessThan(1);
    // The region grew from its corner, so nothing on its left moves.
    expect(now.x).toBe(r.x);
    expect(nodeOf(store, 'west').x).toBe(west);
  });

  it('pushes what lies below a stack a card was added to', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'free',
      nodes: [
        { id: 'c1', label: 'One', group: 'col' },
        { id: 'c2', label: 'Two', group: 'col' },
        { id: 'below', label: 'Below', x: 0, y: 400 },
        { id: 'beside', label: 'Beside', x: 600, y: 400 },
      ],
      edges: [],
      groups: [
        { id: 'col', label: 'To do', x: 0, y: 0, layout: { name: 'stack' } },
      ],
    };
    const { store, editor } = await s.open(doc, { extensions: ON });
    await settled(s, store);
    const frame = () =>
      editor.getGeometry()?.groups.find(g => g.id === 'col') as Rect;
    const gap = 400 - (frame().y + frame().h);
    store.run(addNode, { node: { label: 'Three', group: 'col' } });
    await settled(s, store);
    const now = (nodeOf(store, 'below').y as number) - (frame().y + frame().h);
    expect(now).toBeGreaterThanOrEqual(gap - 0.01);
    expect(now - gap).toBeLessThan(1);
    expect(nodeOf(store, 'below').y).toBeGreaterThan(400);
    expect(nodeOf(store, 'beside').y).toBe(400);
  });
});
