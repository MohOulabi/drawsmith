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
import { createDiagramStore, historyOf } from './store';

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
      () => store.run(C.moveBy, { by: point() }),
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

/* Each step restores only what it changed: a key the step added is taken
   off, a key it dropped is put back where it was, and `style` and `meta`
   are restored one key deep, so a later change to another key stays. */
describe('steps kept as patches', () => {
  const PLAIN: DiagramDoc = doc({
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 0 },
      { id: 'b', label: 'B', x: 200, y: 0 },
    ],
  });

  const nodeA = (store: DiagramStore) =>
    JSON.stringify(store.getState().doc.nodes[0]);

  /** The undo steps, newest last, which a test may change. */
  const undoSteps = (store: DiagramStore) =>
    historyOf(store)[0] as { ops: readonly object[] }[];

  /** Applies `ops`, then takes their step out of the history, as if the
   *  change had been made by something history does not hold. */
  function outside(store: DiagramStore, ops: Op[]): void {
    expect(store.apply(ops)).toMatchObject({ ok: true });
    undoSteps(store).pop();
  }

  for (const [name, ops] of [
    ['adds a key', [{ op: 'update', id: 'a', set: { w: 120 } }]],
    ['drops a key', [{ op: 'update', id: 'a', unset: ['label'] }]],
  ] as [string, Op[]][])
    it(`keeps a step that ${name} as a patch, undone and redone byte for byte`, () => {
      const store = createDiagramStore({ doc: PLAIN });
      const before = bytes(store);
      store.apply(ops);
      const after = bytes(store);
      expect(
        undoSteps(store)
          .at(-1)
          ?.ops.some(op => 'op' in op)
      ).toBe(false);
      expect(store.undo()).toBe(true);
      expect(bytes(store)).toBe(before);
      expect(store.redo()).toBe(true);
      expect(bytes(store)).toBe(after);
    });

  it('puts back a dropped key in its place after another field changed', () => {
    const store = createDiagramStore({ doc: PLAIN });
    store.apply([{ op: 'update', id: 'a', unset: ['label'] }]);
    outside(store, [{ op: 'move', ids: ['a'], by: { x: 10, y: 0 } }]);
    expect(store.undo()).toBe(true);
    expect(nodeA(store)).toBe('{"id":"a","label":"A","x":10,"y":0}');
    expect(store.redo()).toBe(true);
    expect(nodeA(store)).toBe('{"id":"a","x":10,"y":0}');
  });

  it('takes off an added key alone after another field changed', () => {
    const store = createDiagramStore({ doc: PLAIN });
    store.apply([{ op: 'update', id: 'a', set: { w: 120 } }]);
    outside(store, [{ op: 'update', id: 'a', set: { label: 'A2' } }]);
    expect(store.undo()).toBe(true);
    expect(nodeA(store)).toBe('{"id":"a","label":"A2","x":0,"y":0}');
    expect(store.redo()).toBe(true);
    expect(nodeA(store)).toBe('{"id":"a","label":"A2","x":0,"y":0,"w":120}');
  });

  it('keeps a stroke set later when the fill is undone', () => {
    const store = createDiagramStore({ doc: PLAIN });
    store.apply([{ op: 'update', id: 'a', set: { style: { fill: 'rose' } } }]);
    outside(store, [
      { op: 'update', id: 'a', set: { style: { fill: 'rose', color: 'sky' } } },
    ]);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes[0]?.style).toEqual({ color: 'sky' });
    expect(store.redo()).toBe(true);
    expect(nodeA(store)).toBe(
      '{"id":"a","label":"A","x":0,"y":0,"style":{"fill":"rose","color":"sky"}}'
    );
  });

  it('keeps a key of meta set later when another is undone', () => {
    const store = createDiagramStore({ doc: PLAIN });
    store.apply([{ op: 'update', id: 'a', set: { meta: { owner: 'p' } } }]);
    outside(store, [
      { op: 'update', id: 'a', set: { meta: { owner: 'p', acme: 1 } } },
    ]);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes[0]?.meta).toEqual({ acme: 1 });
    expect(store.redo()).toBe(true);
    expect(nodeA(store)).toBe(
      '{"id":"a","label":"A","x":0,"y":0,"meta":{"owner":"p","acme":1}}'
    );
  });

  it('drops style when the undo leaves it empty', () => {
    const store = createDiagramStore({ doc: PLAIN });
    store.apply([
      { op: 'update', id: 'a', set: { style: { fill: 'rose', color: 'sky' } } },
    ]);
    outside(store, [{ op: 'update', id: 'a', unset: ['style.color'] }]);
    expect(store.undo()).toBe(true);
    expect(nodeA(store)).toBe('{"id":"a","label":"A","x":0,"y":0}');
  });

  it('drops style when the undo takes its last key, another step having taken the rest', () => {
    const start = doc({
      nodes: [{ id: 'a', label: 'A', style: { color: 'sky' } }],
    });
    const store = createDiagramStore({ doc: start });
    store.apply([{ op: 'update', id: 'a', set: { style: { fill: 'rose' } } }]);
    outside(store, [{ op: 'update', id: 'a', unset: ['style.color'] }]);
    expect(store.undo()).toBe(true);
    expect(nodeA(store)).toBe('{"id":"a","label":"A"}');
  });

  it('puts back the old order of keys inside style', () => {
    const start = doc({
      nodes: [{ id: 'a', label: 'A', style: { fill: 'rose', color: 'sky' } }],
    });
    const store = createDiagramStore({ doc: start });
    store.apply([{ op: 'update', id: 'a', unset: ['style.fill'] }]);
    store.apply([{ op: 'update', id: 'a', set: { style: { fill: 'amber' } } }]);
    store.undo();
    store.undo();
    expect(bytes(store)).toBe(JSON.stringify(start));
  });

  it('round-trips runs, a lifeline’s room and drop, a message’s room and rows through undo and redo', () => {
    const start = doc({
      nodes: [
        { id: 'p', shape: 'lifeline', label: 'Shop' },
        { id: 'q', shape: 'lifeline', label: 'Bank' },
        { id: 'k', label: 'Order', h: 100, compartments: [['id'], ['save()']] },
      ],
      edges: [
        { id: 'm', from: 'p', to: 'q', variant: 'message', label: 'pay' },
      ],
    });
    const store = createDiagramStore({ doc: start });
    const states = [bytes(store)];
    const step = (ops: Op[]) => {
      const r = store.apply(ops);
      if (!r.ok) throw new Error(JSON.stringify(r));
      states.push(bytes(store));
    };
    step([
      {
        op: 'update',
        id: 'p',
        set: {
          label: 'Shop front',
          labelRuns: [{ text: 'Shop', fontWeight: 700 }, { text: ' front' }],
        },
      },
    ]);
    step([{ op: 'update', id: 'q', set: { room: 40, drop: 24 } }]);
    step([
      {
        op: 'update',
        id: 'm',
        set: {
          room: 30,
          labelRuns: [{ text: 'pa', italic: true }, { text: 'y' }],
        },
      },
    ]);
    // Another field of the same elements after, so each patch has to put
    // back its own keys alone.
    step([{ op: 'update', id: 'p', set: { stem: 300 } }]);
    step([{ op: 'update', id: 'q', set: { room: -8 }, unset: ['drop'] }]);
    store.run(C.addRow, { id: 'k', compartment: 1, row: 0, rowHeight: 20 });
    states.push(bytes(store));
    store.run(C.setRow, { id: 'k', compartment: 1, row: 1, text: 'cancel()' });
    states.push(bytes(store));
    step([{ op: 'update', id: 'm', unset: ['labelRuns', 'room'] }]);
    step([{ op: 'update', id: 'p', set: { label: 'Shop' } }]);
    expect(undoSteps(store).every(s => !s.ops.some(op => 'op' in op))).toBe(
      true
    );
    for (let i = states.length - 2; i >= 0; i--) {
      expect(store.undo()).toBe(true);
      expect(bytes(store)).toBe(states[i]);
    }
    for (let i = 1; i < states.length; i++) {
      expect(store.redo()).toBe(true);
      expect(bytes(store)).toBe(states[i]);
    }
  });
});
