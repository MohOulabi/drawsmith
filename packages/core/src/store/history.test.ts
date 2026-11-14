import { describe, expect, it } from 'vitest';
import type { Rand } from '../coerce/test-docs';
import { mulberry32, pick, validDoc } from '../coerce/test-docs';
import * as C from '../commands';
import { doc } from '../commands/test-commands';
import type { DiagramDoc } from '../model/types';
import { applyOps } from '../ops/apply';
import { randomBatch, sequenceDoc } from '../ops/test-ops';
import type { Op } from '../ops/types';
import { validateDoc } from '../schema/validate';
import type { Open } from './history';
import { absorb, pack, unpack } from './history';
import type { DiagramStore } from './store';
import { createDiagramStore } from './store';

const FLOW: DiagramDoc = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 200, y: 0, style: { color: 'rose' } },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
});

const bytes = (store: DiagramStore) => JSON.stringify(store.getState().doc);

describe('history', () => {
  it('makes one step of one command, even one with many ops', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.deleteElements, { ids: ['a', 'b', 'ab'] });
    expect(store.getState().doc.nodes).toEqual([]);
    store.undo();
    expect(store.getState()).toMatchObject({ doc: FLOW, canUndo: false });
  });

  it('restores exact bytes across commands and host ops', () => {
    const store = createDiagramStore({ doc: FLOW });
    const states = [bytes(store)];
    store.run(C.addNode, { node: { label: 'new' }, at: { x: 1, y: 1 } });
    states.push(bytes(store));
    store.apply([{ op: 'document', set: { meta: { acme: { v: 1 } } } }]);
    states.push(bytes(store));
    store.run(C.styleSelection, { ids: ['b'], style: { color: null } });
    states.push(bytes(store));
    store.apply([{ op: 'reorder', id: 'a', to: 2 }]);
    states.push(bytes(store));
    store.run(C.group, { ids: ['a', 'n1'] });
    states.push(bytes(store));
    for (let i = states.length - 2; i >= 0; i--) {
      store.undo();
      expect(bytes(store)).toBe(states[i]);
    }
    for (let i = 1; i < states.length; i++) {
      store.redo();
      expect(bytes(store)).toBe(states[i]);
    }
  });

  it('clears redo on a new action', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.relabel, { id: 'a', label: 'one' });
    store.undo();
    expect(store.getState().canRedo).toBe(true);
    store.run(C.relabel, { id: 'a', label: 'two' });
    expect(store.getState().canRedo).toBe(false);
    expect(store.redo()).toBe(false);
  });

  it('keeps at most the configured number of steps', () => {
    const store = createDiagramStore({ doc: FLOW, historyLimit: 3 });
    for (let i = 1; i <= 5; i++)
      store.run(C.relabel, { id: 'a', label: `v${i}` });
    let undone = 0;
    while (store.undo()) undone++;
    expect(undone).toBe(3);
    expect(store.getState().doc.nodes[0]?.label).toBe('v2');
    let redone = 0;
    while (store.redo()) redone++;
    expect(redone).toBe(3);
  });

  it('leaves everything as it was after a refused batch', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.relabel, { id: 'a', label: 'x' });
    store.undo();
    const before = store.getState();
    expect(
      store.apply([{ op: 'move', ids: ['ab'], by: { x: 1, y: 1 } }])
    ).toMatchObject({ ok: false, reason: 'refused' });
    expect(store.getState()).toBe(before);
    expect(store.redo()).toBe(true);
  });

  it('restores the selection that went with each step', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a']);
    store.run(C.duplicate, {});
    expect(store.getState().selection).toEqual(['n1']);
    store.select(['b']);
    store.undo();
    expect(store.getState().selection).toEqual(['a']);
    store.redo();
    expect(store.getState().selection).toEqual(['n1']);
  });
});

describe('packing', () => {
  it('gives back the exact ops for random batches', () => {
    const rand = mulberry32(7);
    const tryApply = (d: DiagramDoc, ops: unknown[]) => {
      const r = applyOps(d, ops);
      return r.ok ? r.doc : undefined;
    };
    let checked = 0;
    for (let i = 0; i < 300; i++) {
      const before = i % 3 === 0 ? sequenceDoc(rand) : validDoc(rand, 16);
      const r = applyOps(before, randomBatch(rand, before, tryApply, 6));
      if (!r.ok) continue;
      const back = unpack(
        pack(r.inverse, r.doc),
        JSON.parse(JSON.stringify(r.doc))
      );
      expect(JSON.stringify(back)).toBe(JSON.stringify(r.inverse));
      checked++;
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('keeps one value per changed field', () => {
    const r = applyOps(FLOW, [
      { op: 'move', ids: ['a', 'b'], by: { x: 1, y: 1 } },
    ]);
    if (!r.ok) throw new Error('refused');
    expect(pack(r.inverse, r.doc)).toEqual([
      {
        kind: 'node',
        keys: ['x', 'y'],
        ids: ['a', 'b'],
        vals: Float64Array.from([0, 0, 200, 0]),
      },
    ]);
  });

  it('keeps one old copy per element across a long gesture', () => {
    const open: Open = { ops: [], plain: true, ids: new Set() };
    let cur = FLOW;
    for (let i = 0; i < 100; i++) {
      const r = applyOps(cur, [
        { op: 'move', ids: ['a', 'b'], by: { x: 1, y: 0 } },
      ]);
      if (!r.ok) throw new Error('refused');
      absorb(open, r.inverse, r.doc);
      cur = r.doc;
    }
    expect(open.ops).toHaveLength(2);
    const back = applyOps(cur, open.ops);
    expect(back.ok && JSON.stringify(back.doc)).toBe(JSON.stringify(FLOW));
  });

  it('keeps every frame once references change', () => {
    const open: Open = { ops: [], plain: true, ids: new Set() };
    let cur = FLOW;
    const frames: Op[][] = [
      [{ op: 'update', id: 'a', set: { label: 'x' } }],
      [{ op: 'update', id: 'ab', set: { to: 'a' } }],
      [{ op: 'update', id: 'a', set: { label: 'y' } }],
    ];
    for (const ops of frames) {
      const r = applyOps(cur, ops);
      if (!r.ok) throw new Error('refused');
      absorb(open, r.inverse, r.doc);
      cur = r.doc;
    }
    expect(open.plain).toBe(false);
    expect(open.ops).toHaveLength(3);
    const back = applyOps(cur, open.ops);
    expect(back.ok && JSON.stringify(back.doc)).toBe(JSON.stringify(FLOW));
  });
});

/* Random use of the store: commands with random arguments, host batches,
   gestures (some cancelled) and transactions, then all the way back and
   forward again. */
describe('a seeded sequence', () => {
  function anyId(rand: Rand, d: DiagramDoc): string {
    const ids = [
      ...d.nodes.map(n => n.id),
      ...d.edges.map(e => e.id),
      ...(d.groups ?? []).map(g => g.id),
    ];
    return ids.length > 0 ? pick(rand, ids) : 'none';
  }

  function step(rand: Rand, store: DiagramStore): void {
    const d = store.getState().doc;
    const id = () => anyId(rand, d);
    const point = () => ({
      x: Math.round(rand() * 400),
      y: Math.round(rand() * 400),
    });
    if (rand() < 0.3) store.select([id(), id()]);
    const r = rand();
    if (r < 0.1) {
      const tryApply = (x: DiagramDoc, ops: unknown[]) => {
        const res = applyOps(x, ops);
        return res.ok ? res.doc : undefined;
      };
      store.apply(randomBatch(rand, d, tryApply, 4) as Op[]);
      return;
    }
    if (r < 0.18) {
      const g = store.gesture();
      for (let i = 0; i < 1 + rand() * 8; i++)
        g.run(C.moveBy, { by: { x: rand() * 10 - 5, y: rand() * 10 - 5 } });
      if (rand() < 0.3) g.cancel();
      else g.commit();
      return;
    }
    if (r < 0.24) {
      store.transact(() => {
        store.run(C.addNode, { node: { label: 'tx' }, at: point() });
        store.run(C.connect, { from: id(), to: id() });
      });
      return;
    }
    const commands: (() => void)[] = [
      () => store.run(C.addNode, { node: { label: 'n' }, at: point() }),
      () => store.run(C.connect, { from: id(), to: id() }),
      () => store.run(C.deleteElements, {}),
      () => store.run(C.relabel, { id: id(), label: rand() < 0.2 ? '' : 'L' }),
      () => store.run(C.patch, { id: id(), set: { name: 'x', link: null } }),
      () =>
        store.run(C.styleSelection, {
          style: pick(rand, [
            { color: 'teal' },
            { color: null, fill: 'amber' },
            { shape: 'circle' },
            { toHead: 'open', dash: true },
            { messageType: 'async' },
          ] as const),
        }),
      () => store.run(C.moveBy, { by: point(), waypoints: 'drop' }),
      () =>
        store.run(C.resize, { id: id(), box: { ...point(), w: 50, h: 40 } }),
      () => store.run(C.setWaypoints, { id: id(), waypoints: [point()] }),
      () => store.run(C.group, {}),
      () => store.run(C.ungroup, {}),
      () => store.run(C.align, { edge: 'left' }),
      () => store.run(C.distribute, { axis: 'v' }),
      () => store.run(C.bringToFront, {}),
      () => store.run(C.sendToBack, {}),
      () => store.run(C.reorderByOne, { id: id(), dir: 'down' }),
      () => store.run(C.setHidden, {}),
      () => store.run(C.duplicate, {}),
      () =>
        store.run(C.setGrid, { grid: pick(rand, ['dots', 'lines'] as const) }),
      () => store.run(C.setDirection, { direction: 'LR' }),
      () => store.run(C.setBackground, { color: rand() < 0.5 ? null : 'sky' }),
      () => store.undo(),
      () => store.redo(),
    ];
    pick(rand, commands)();
  }

  for (const seed of [1, 2, 3, 4]) {
    it(`undoes and redoes a few hundred random actions exactly (seed ${seed})`, () => {
      const rand = mulberry32(seed);
      const start = seed % 2 === 0 ? sequenceDoc(rand) : validDoc(rand, 20);
      const store = createDiagramStore({ doc: start, historyLimit: 10_000 });
      for (let i = 0; i < 300; i++) {
        step(rand, store);
        if (i % 25 === 0) {
          const valid = validateDoc(store.getState().doc);
          expect(valid.ok ? [] : valid.issues).toEqual([]);
        }
      }
      while (store.redo());
      const end = bytes(store);
      let steps = 0;
      while (store.undo()) steps++;
      expect(steps).toBeGreaterThan(100);
      expect(bytes(store)).toBe(JSON.stringify(start));
      while (store.redo());
      expect(bytes(store)).toBe(end);
    });
  }
});
