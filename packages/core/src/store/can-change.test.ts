import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addNode,
  connect,
  deleteElements,
  relabel,
} from '../commands/elements';
import { moveBy, resize } from '../commands/geometry';
import type {
  CanChange,
  ChangeQuestion,
  EditPolicy,
  PolicyLayer,
} from '../commands/policy';
import { doc } from '../commands/test-commands';
import type { DiagramDoc } from '../model/types';
import { createDiagramStore } from './store';

/* The store's `canChange`: a change a person makes is asked about whole
   before it lands, and a refused one changes nothing, history and redo
   included. Then what extensions add beside the host's policy: asked
   before the host's, in the order added, and taken off again. */

const PICTURE = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A', meta: { keep: true } },
    { id: 'b', x: 200, y: 0, w: 100, h: 40, label: 'B' },
  ],
  edges: [],
});

/** Refuses any change that takes away a node whose `meta` says `keep`. */
const keepTagged: CanChange = ({ doc: before, after }) => {
  const gone = before.nodes.filter(
    n =>
      (n.meta as { keep?: boolean } | undefined)?.keep &&
      !after.nodes.some(m => m.id === n.id)
  );
  return gone.length === 0 || { allowed: false, reason: 'kept' };
};

const ids = (d: DiagramDoc) => d.nodes.map(n => n.id);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('canChange on what a person does', () => {
  it('refuses a delete of a tagged node and changes nothing', () => {
    const store = createDiagramStore({ doc: PICTURE, canChange: keepTagged });
    store.run(relabel, { id: 'b', label: 'B2' });
    store.undo();
    store.select(['a']);
    const before = store.getState();
    const heard = vi.fn();
    store.subscribe(heard);
    const out = store.run(deleteElements, {});
    expect(out).toMatchObject({
      ok: true,
      changed: false,
      refusal: { by: 'canChange', reason: 'kept' },
    });
    expect(store.getState()).toBe(before);
    expect(store.getState().history.redo).toHaveLength(1);
    expect(heard).not.toHaveBeenCalled();
  });

  it('lets other changes land, and is asked with the whole change', () => {
    const asked: ChangeQuestion[] = [];
    const store = createDiagramStore({
      doc: PICTURE,
      canChange: q => {
        asked.push(q);
        return keepTagged(q);
      },
    });
    store.select(['b']);
    const out = store.run(deleteElements, {});
    expect(out.ok && out.changed).toBe(true);
    expect(ids(store.getState().doc)).toEqual(['a']);
    const q = asked[0] as ChangeQuestion;
    expect(q.via).toBe('user');
    expect(q.doc).toBe(PICTURE);
    expect(q.after).toBe(store.getState().doc);
    expect(q.ops).toEqual([{ op: 'remove', id: 'b' }]);
  });

  it('refuses the undo of a tagged node’s creation and keeps both lists', () => {
    const store = createDiagramStore({ doc: PICTURE, canChange: keepTagged });
    store.run(addNode, {
      node: { id: 'c', label: 'C', meta: { keep: true } },
      at: { x: 0, y: 100 },
    });
    store.run(relabel, { id: 'b', label: 'B2' });
    store.undo();
    const before = store.getState();
    expect(before.history.undo).toHaveLength(1);
    expect(before.history.redo).toHaveLength(1);
    expect(store.undo()).toBe(false);
    expect(store.getState().doc).toBe(before.doc);
    expect(store.getState().history).toBe(before.history);
    expect(store.getState().canUndo).toBe(true);
    // Going to the start takes the creation back too: refused whole.
    expect(store.goTo(null)).toBe(false);
    expect(store.getState().doc).toBe(before.doc);
    // The redo above it may still be made again.
    expect(store.redo()).toBe(true);
    expect(store.getState().doc.nodes.find(n => n.id === 'b')?.label).toBe(
      'B2'
    );
  });

  it('is asked about an undo and a redo as such', () => {
    const vias: string[] = [];
    const store = createDiagramStore({
      doc: PICTURE,
      canChange: q => {
        vias.push(q.via);
        return q.via !== 'redo';
      },
    });
    store.run(relabel, { id: 'b', label: 'B2' });
    expect(store.undo()).toBe(true);
    const before = store.getState();
    expect(store.redo()).toBe(false);
    expect(store.getState().history).toBe(before.history);
    expect(vias).toEqual(['user', 'undo', 'redo']);
  });

  it('takes a refused gesture back whole as it ends', () => {
    const store = createDiagramStore({ doc: PICTURE, canChange: keepTagged });
    store.run(relabel, { id: 'b', label: 'B2' });
    store.undo();
    store.select(['b']);
    const before = store.getState();
    const sources: string[] = [];
    store.onOps(e => sources.push(e.source));
    const g = store.gesture();
    g.run(moveBy, { ids: ['a'], by: { x: 10, y: 0 } });
    g.run(moveBy, { ids: ['a'], by: { x: 10, y: 0 } });
    g.apply([{ op: 'remove', id: 'a' }]);
    expect(ids(store.getState().doc)).toEqual(['b']);
    expect(g.commit()).toBe(true);
    expect(g.open).toBe(false);
    expect(store.getState().doc).toEqual(before.doc);
    expect(store.getState().selection).toEqual(['b']);
    expect(store.getState().history.undo).toEqual(before.history.undo);
    expect(store.getState().history.redo).toEqual(before.history.redo);
    expect(store.getState().gesture).toBe(false);
    expect(sources.at(-1)).toBe('cancel');
  });

  it('asks a gesture once, as it ends, and keeps one it allows', () => {
    const asked = vi.fn(keepTagged);
    const store = createDiagramStore({ doc: PICTURE, canChange: asked });
    const g = store.gesture();
    g.run(moveBy, { ids: ['a'], by: { x: 10, y: 0 } });
    g.run(moveBy, { ids: ['a'], by: { x: 10, y: 0 } });
    expect(asked).not.toHaveBeenCalled();
    g.commit();
    expect(asked).toHaveBeenCalledTimes(1);
    const q = asked.mock.calls[0]?.[0] as ChangeQuestion;
    expect(q.doc.nodes[0]?.x).toBe(0);
    expect(q.after.nodes[0]?.x).toBe(20);
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('takes a refused transaction back with nothing heard', () => {
    const store = createDiagramStore({ doc: PICTURE, canChange: keepTagged });
    const before = store.getState();
    const heard = vi.fn();
    store.subscribe(heard);
    const value = store.transact(() => {
      store.run(relabel, { id: 'b', label: 'B2' });
      store.run(deleteElements, { ids: ['a'] });
      return 7;
    });
    expect(value).toBe(7);
    expect(store.getState()).toBe(before);
    expect(heard).not.toHaveBeenCalled();
  });

  it('never asks about a load, a host’s batch, ignorePolicy or a writing', () => {
    const asked = vi.fn(() => false);
    const store = createDiagramStore({ doc: PICTURE, canChange: asked });
    store.apply([{ op: 'remove', id: 'b' }]);
    store.run(relabel, { id: 'a', label: 'A2' }, { ignorePolicy: true });
    store.load(PICTURE);
    const w = store.stream();
    w.apply([{ op: 'remove', id: 'b' }]);
    w.end();
    // A host's transaction of its own batches.
    store.transact(() => store.apply([{ op: 'remove', id: 'a' }]));
    expect(asked).not.toHaveBeenCalled();
    expect(store.getState().doc.nodes).toHaveLength(0);
  });

  it('asks a batch a person applies', () => {
    const store = createDiagramStore({ doc: PICTURE, canChange: keepTagged });
    const out = store.apply([{ op: 'remove', id: 'a' }], { source: 'user' });
    expect(out).toMatchObject({ ok: true, changed: false });
    expect(ids(store.getState().doc)).toEqual(['a', 'b']);
  });

  it('comes after read-only, which refuses first', () => {
    const asked = vi.fn(() => true);
    const store = createDiagramStore({
      doc: PICTURE,
      readOnly: true,
      canChange: asked,
    });
    const out = store.run(relabel, { id: 'b', label: 'B2' });
    expect(out).toMatchObject({ refusal: { by: 'readOnly' } });
    expect(asked).not.toHaveBeenCalled();
  });

  it('takes one that throws as yes, with one warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = createDiagramStore({
      doc: PICTURE,
      canChange: () => {
        throw new Error('no');
      },
    });
    store.run(relabel, { id: 'b', label: 'B2' });
    store.run(relabel, { id: 'b', label: 'B3' });
    expect(store.getState().doc.nodes[1]?.label).toBe('B3');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('what extensions add beside the host’s policy', () => {
  it('changes nothing for a store with no layer', () => {
    const policy: EditPolicy = { canConnect: () => true };
    const store = createDiagramStore({ doc: PICTURE, ...policy });
    const held = store.getState().policy;
    const off = store.addPolicy({});
    expect(store.getState().policy).toBe(held);
    off();
    expect(store.getState().policy).toBe(held);
  });

  it('asks each layer in the order added, then the host’s', () => {
    const order: string[] = [];
    const says =
      (name: string, yes = true): CanChange =>
      () => {
        order.push(name);
        return yes || { allowed: false, reason: name };
      };
    const store = createDiagramStore({ doc: PICTURE, canChange: says('host') });
    const offOne = store.addPolicy({ canChange: says('one') });
    store.addPolicy({ canChange: says('two') });
    store.run(relabel, { id: 'b', label: 'B2' });
    expect(order).toEqual(['one', 'two', 'host']);
    order.length = 0;
    // The host's new rule replaces its own and leaves the layers.
    store.setPolicy({ canChange: says('host2', false) });
    const out = store.run(relabel, { id: 'b', label: 'B3' });
    expect(order).toEqual(['one', 'two', 'host2']);
    expect(out).toMatchObject({
      refusal: { by: 'canChange', reason: 'host2' },
    });
    order.length = 0;
    offOne();
    offOne();
    store.setPolicy({});
    store.run(relabel, { id: 'b', label: 'B4' });
    expect(order).toEqual(['two']);
  });

  it('stops at the first that refuses', () => {
    const later = vi.fn(() => true);
    const store = createDiagramStore({ doc: PICTURE, canChange: later });
    store.addPolicy({ canChange: () => ({ allowed: false, reason: 'one' }) });
    const out = store.run(relabel, { id: 'b', label: 'B2' });
    expect(out).toMatchObject({ refusal: { by: 'canChange', reason: 'one' } });
    expect(later).not.toHaveBeenCalled();
  });

  it('keeps the host’s own when its policy is read back and given again', () => {
    const host = vi.fn(() => true);
    const store = createDiagramStore({ doc: PICTURE, canChange: host });
    const layer = vi.fn(() => true);
    const off = store.addPolicy({ canChange: layer });
    store.setPolicy({
      ...store.getState().policy,
      abilities: { delete: false },
    });
    off();
    expect(store.getState().policy.canChange).toBe(host);
    expect(store.getState().policy.abilities?.delete).toBe(false);
  });

  it('asks every canConnect, and connects only when all agree', () => {
    const order: string[] = [];
    const store = createDiagramStore({
      doc: PICTURE,
      canConnect: () => {
        order.push('host');
        return true;
      },
    });
    const off = store.addPolicy({
      canConnect: () => {
        order.push('layer');
        return { allowed: false, reason: 'no lines' };
      },
    });
    const out = store.run(connect, { from: 'a', to: 'b' });
    expect(out).toMatchObject({
      refusal: { by: 'canConnect', reason: 'no lines' },
    });
    expect(order).toEqual(['layer']);
    off();
    expect(store.run(connect, { from: 'a', to: 'b' })).toMatchObject({
      changed: true,
    });
  });

  it('chains onMove: each is asked with the place the one before gave', () => {
    const seen: number[] = [];
    // The host keeps things right of 0; the layer snaps to tens.
    const store = createDiagramStore({
      doc: PICTURE,
      onMove: q => {
        seen.push(q.to.x);
        return { x: Math.max(0, q.to.x), y: q.to.y };
      },
    });
    store.addPolicy({
      onMove: q => {
        seen.push(q.to.x);
        return { x: Math.round(q.to.x / 10) * 10, y: q.to.y };
      },
    });
    store.run(moveBy, { ids: ['b'], by: { x: 13, y: 0 } });
    expect(seen).toEqual([213, 210]);
    expect(store.getState().doc.nodes[1]?.x).toBe(210);
    seen.length = 0;
    store.run(moveBy, { ids: ['a'], by: { x: -14, y: 0 } });
    expect(seen).toEqual([-14, -10]);
    expect(store.getState().doc.nodes[0]?.x).toBe(0);
  });

  it('refuses a move when any onMove refuses', () => {
    const store = createDiagramStore({ doc: PICTURE, onMove: q => q.to });
    store.addPolicy({ onMove: () => false });
    const out = store.run(moveBy, { ids: ['a'], by: { x: 5, y: 0 } });
    expect(out).toMatchObject({ refusal: { by: 'onMove' } });
  });

  it('chains onResize: each is asked with the boxes the one before gave', () => {
    const seen: number[] = [];
    const store = createDiagramStore({
      doc: PICTURE,
      onResize: q => {
        seen.push(q.to.a?.w ?? 0);
        return { a: { ...(q.to.a as NonNullable<typeof q.to.a>), h: 50 } };
      },
    });
    const layer: PolicyLayer = {
      onResize: q => {
        seen.push(q.to.a?.w ?? 0);
        return { a: { ...(q.to.a as NonNullable<typeof q.to.a>), w: 120 } };
      },
    };
    store.addPolicy(layer);
    store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 111, h: 40 } });
    expect(seen).toEqual([111, 120]);
    const a = store.getState().doc.nodes[0];
    expect([a?.w, a?.h]).toEqual([120, 50]);
  });

  it('chains onImport and onExport in the same order', () => {
    const trail = (d: DiagramDoc) => (d.meta as { by?: string })?.by ?? '';
    const store = createDiagramStore({
      doc: PICTURE,
      onImport: e => ({ ...e.doc, meta: { by: `${trail(e.doc)}host` } }),
    });
    store.addPolicy({
      onImport: e => ({ ...e.doc, meta: { by: `${trail(e.doc)}layer,` } }),
      onExport: () => false,
    });
    const { onImport, onExport } = store.getState().policy;
    const out = onImport?.({ doc: PICTURE, format: 'json', warnings: [] });
    expect(trail(out as DiagramDoc)).toBe('layer,host');
    expect(onExport?.({ doc: PICTURE, format: 'svg' })).toBe(false);
  });
});
