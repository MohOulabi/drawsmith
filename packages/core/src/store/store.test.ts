import { afterEach, describe, expect, it, vi } from 'vitest';

import { moveBy, relabel, setDirection } from '../commands';
import { doc } from '../commands/test-commands';
import type { DiagramDoc } from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import type { DiagramStore } from './store';
import { createDiagramStore, historyOf } from './store';

const FLOW: DiagramDoc = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 200, y: 0 },
    { id: 'c', label: 'C', x: 400, y: 0, group: 'inner' },
    { id: 'd', label: 'D', x: 400, y: 100, group: 'outer' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
  groups: [{ id: 'outer' }, { id: 'inner', group: 'outer' }],
});

/** FLOW with groups that are not drawn: each selects as one unit. */
const UNDRAWN: DiagramDoc = doc({
  ...FLOW,
  groups: [
    { id: 'outer', frame: false },
    { id: 'inner', group: 'outer', frame: false },
  ],
});

const LABEL_A: Op[] = [{ op: 'update', id: 'a', set: { label: 'A2' } }];

/** Records every event of a store, by kind, in delivery order. */
function record(store: DiagramStore): string[] {
  const log: string[] = [];
  store.onOps(e => log.push(`ops:${e.source}:${e.version}`));
  store.onChange(e => log.push(`change:${e.source}:${e.version}`));
  store.onSelectionChange(e => log.push(`selection:${e.selection.join()}`));
  store.subscribe(() => log.push(`state:${store.getState().version}`));
  return log;
}

describe('the store', () => {
  it('starts from an empty document, not a sample', () => {
    const s = createDiagramStore().getState();
    expect(s.doc).toEqual({ version: 1, nodes: [], edges: [] });
    expect(s).toMatchObject({ version: 0, selection: [], canUndo: false });
  });

  it('applies a batch, keeping untouched elements the same objects', () => {
    const store = createDiagramStore({ doc: FLOW });
    const r = store.apply(LABEL_A);
    expect(r).toMatchObject({ ok: true, changed: true, version: 1 });
    const { doc: after } = store.getState();
    expect(after.nodes[0]?.label).toBe('A2');
    expect(after.nodes[1]).toBe(FLOW.nodes[1]);
    expect(after.edges).toBe(FLOW.edges);
    expect(FLOW.nodes[0]?.label).toBe('A');
  });

  it('reports a refused batch, and changes nothing', () => {
    const store = createDiagramStore({ doc: FLOW });
    const log = record(store);
    const before = store.getState();
    const r = store.apply([...LABEL_A, { op: 'remove', id: 'nope' }]);
    expect(r).toMatchObject({
      ok: false,
      reason: 'refused',
      issue: { code: 'not-found', path: '[1].id' },
    });
    expect(store.getState()).toBe(before);
    expect(log).toEqual([]);
  });

  it('does nothing for an empty batch', () => {
    const store = createDiagramStore({ doc: FLOW });
    const log = record(store);
    expect(store.apply([])).toMatchObject({ ok: true, changed: false });
    expect(log).toEqual([]);
  });
});

describe('events', () => {
  it('come in a fixed order: ops, change, selection, state', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a', 'b']);
    const log = record(store);
    store.apply([{ op: 'remove', id: 'b' }]);
    expect(log).toEqual([
      'ops:host:1',
      'change:host:1',
      'selection:a',
      'state:1',
    ]);
  });

  it('carry the batch, its inverse and the document it made', () => {
    const store = createDiagramStore({ doc: FLOW });
    let seen: DiagramDoc | undefined;
    store.onOps(e => {
      expect(e.ops).toEqual(LABEL_A);
      expect(e.inverse).toEqual([{ op: 'replace', node: FLOW.nodes[0] }]);
      expect(e.transient).toBe(false);
      seen = e.doc;
    });
    store.apply(LABEL_A);
    expect(seen).toBe(store.getState().doc);
  });

  it('let a listener change the store; its events follow in order', () => {
    const store = createDiagramStore({ doc: FLOW });
    const log = record(store);
    let nested: unknown;
    const stop = store.onOps(e => {
      if (e.version !== 1) return;
      nested = store.apply([{ op: 'update', id: 'b', set: { label: 'B2' } }]);
      // The change is made at once.
      expect(store.getState().version).toBe(2);
    });
    store.apply(LABEL_A);
    stop();
    expect(nested).toMatchObject({ ok: true, version: 2 });
    expect(log).toEqual([
      'ops:host:1',
      'change:host:1',
      'state:2',
      'ops:host:2',
      'change:host:2',
      'state:2',
    ]);
    // Both are undo steps of their own.
    store.undo();
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
  });

  it('reach every listener when one throws, then throw', () => {
    const store = createDiagramStore({ doc: FLOW });
    let after = 0;
    store.onOps(() => {
      throw new Error('boom');
    });
    store.onOps(() => after++);
    expect(() => store.apply(LABEL_A)).toThrow('boom');
    expect(after).toBe(1);
    expect(store.getState().doc.nodes[0]?.label).toBe('A2');
  });

  it('survive a listener that stops itself while being called', () => {
    const store = createDiagramStore({ doc: FLOW });
    const calls: string[] = [];
    const stop = store.subscribe(() => {
      calls.push('first');
      stop();
    });
    store.subscribe(() => calls.push('second'));
    store.apply(LABEL_A);
    store.apply([{ op: 'update', id: 'a', set: { label: 'A3' } }]);
    expect(calls).toEqual(['first', 'second', 'second']);
  });
});

/* A write that changes nothing must not wake subscribers or make a new
   state object: views compare by identity, and some writes (a selection set
   on every pointer move) repeat often. */
describe('writes that change nothing', () => {
  it('do not notify', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a']);
    let notifies = 0;
    const stop = store.subscribe(() => notifies++);
    for (let i = 0; i < 20; i++) {
      store.select(['a']);
      store.run(relabel, { id: 'a', label: 'A' });
      store.apply([]);
    }
    stop();
    expect(notifies).toBe(0);
  });

  it('keep the same state object', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a', 'b']);
    const first = store.getState();
    store.select(['a', 'b', 'nope']);
    expect(store.getState()).toBe(first);
  });

  it('still notify on a real change', () => {
    const store = createDiagramStore({ doc: FLOW });
    let notifies = 0;
    const stop = store.subscribe(() => notifies++);
    store.select(['a']);
    store.select(['b']);
    stop();
    expect(notifies).toBe(2);
    expect(store.getState().selection).toEqual(['b']);
  });
});

describe('selection', () => {
  it('drops removed elements and leaves a removed entered group', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['c', 'ab'], { entered: 'inner' });
    store.apply([
      { op: 'remove', id: 'c' },
      { op: 'ungroup', id: 'inner' },
    ]);
    expect(store.getState()).toMatchObject({
      selection: ['ab'],
      entered: null,
    });
  });

  it('selects the outermost undrawn group for a click on a member', () => {
    const store = createDiagramStore({ doc: UNDRAWN });
    store.selectUnit('c');
    expect(store.getState().selection).toEqual(['outer']);
    store.selectUnit('ab', { toggle: true });
    expect(store.getState().selection).toEqual(['outer', 'ab']);
    store.selectUnit('d', { toggle: true });
    expect(store.getState().selection).toEqual(['ab']);
  });

  it('enters one level per double click, then picks members', () => {
    const store = createDiagramStore({ doc: UNDRAWN });
    store.enter('c');
    expect(store.getState()).toMatchObject({
      selection: ['inner'],
      entered: 'outer',
    });
    store.enter('c');
    expect(store.getState()).toMatchObject({
      selection: ['c'],
      entered: 'inner',
    });
    store.enter('c');
    expect(store.getState()).toMatchObject({
      selection: ['c'],
      entered: 'inner',
    });
    // Inside the entered group a click picks the child that holds it.
    store.selectUnit('c');
    expect(store.getState()).toMatchObject({
      selection: ['c'],
      entered: 'inner',
    });
    // Outside it, a click leaves the group.
    store.selectUnit('a');
    expect(store.getState()).toMatchObject({ selection: ['a'], entered: null });
  });

  it('selects a member of a drawn frame as itself, and the frame by itself', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.selectUnit('c');
    expect(store.getState().selection).toEqual(['c']);
    store.selectUnit('d');
    expect(store.getState().selection).toEqual(['d']);
    // A frame in a frame, hit on its border or title.
    store.selectUnit('inner');
    expect(store.getState().selection).toEqual(['inner']);
    store.selectUnit('outer', { toggle: true });
    expect(store.getState().selection).toEqual(['inner', 'outer']);
    // There is nothing to enter.
    store.enter('c');
    expect(store.getState()).toMatchObject({ selection: ['c'], entered: null });
  });

  it('stops at a drawn frame between a member and an undrawn group', () => {
    // An undrawn group inside a frame, and an undrawn group holding a
    // frame.
    const mixed = doc({
      nodes: [
        { id: 'p', x: 0, y: 0, group: 'loose' },
        { id: 'q', x: 0, y: 100, group: 'framed' },
        { id: 'r', x: 0, y: 200, group: 'framed' },
      ],
      groups: [
        { id: 'top', frame: false },
        { id: 'framed', group: 'top' },
        { id: 'loose', group: 'framed', frame: false },
      ],
    });
    const store = createDiagramStore({ doc: mixed });
    store.selectUnit('p');
    expect(store.getState().selection).toEqual(['loose']);
    store.selectUnit('q');
    expect(store.getState().selection).toEqual(['q']);
    // The frame itself is held by an undrawn group, which it selects.
    store.selectUnit('framed');
    expect(store.getState().selection).toEqual(['top']);
    // Entering goes into the undrawn group a click selects.
    store.enter('p');
    expect(store.getState()).toMatchObject({
      selection: ['p'],
      entered: 'loose',
    });
    store.enter('framed');
    expect(store.getState()).toMatchObject({
      selection: ['framed'],
      entered: 'top',
    });
    store.selectAll();
    expect(store.getState().selection).toEqual(['top']);
  });

  it('selects all top-level units and edges, and clears', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.selectAll();
    expect(store.getState().selection).toEqual(['outer', 'a', 'b', 'ab']);
    store.clearSelection();
    expect(store.getState().selection).toEqual([]);
  });

  it('follows commands, and is not itself an undo step', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a']);
    expect(store.getState().canUndo).toBe(false);
    store.run(moveBy, { by: { x: 1, y: 1 } });
    store.select(['b']);
    store.undo();
    expect(store.getState().selection).toEqual(['a']);
  });
});

describe('the version guard', () => {
  /** A layout that finishes when the test says so. */
  function slowLayout(store: DiagramStore, x: number) {
    const version = store.getState().version;
    const ops: Op[] = store
      .getState()
      .doc.nodes.map(n => ({ op: 'update', id: n.id, set: { x, y: 0 } }));
    return {
      finish: (merge = false) =>
        store.apply(ops, { ifVersion: version, merge }),
    };
  }

  it('drops a layout that finishes after the user edited', () => {
    const store = createDiagramStore({ doc: FLOW });
    const layout = slowLayout(store, 999);
    store.run(moveBy, { ids: ['a'], by: { x: 5, y: 5 } });
    const moved = store.getState();
    expect(layout.finish()).toEqual({
      ok: false,
      reason: 'stale',
      version: moved.version,
    });
    expect(store.getState()).toBe(moved);
    expect(moved.doc.nodes[0]).toMatchObject({ x: 5, y: 5 });
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
    expect(store.getState().canUndo).toBe(false);
  });

  it('applies a layout that finishes first, as part of the action', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(setDirection, { direction: 'LR' });
    const layout = slowLayout(store, 7);
    expect(layout.finish(true)).toMatchObject({ ok: true });
    expect(store.getState().doc).toMatchObject({ direction: 'LR' });
    // Direction and layout undo together: one step, not two.
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
    expect(store.getState().canUndo).toBe(false);
    store.redo();
    expect(store.getState().doc.nodes.every(n => n.x === 7)).toBe(true);
  });

  it('never lets a slow earlier load replace a later one', () => {
    const store = createDiagramStore({ doc: FLOW });
    const docA = doc({ nodes: [{ id: 'fromA' }] });
    const docB = doc({ nodes: [{ id: 'fromB' }] });
    // Each load goes in at once, unplaced; its layout follows, guarded.
    store.load(docA);
    const layoutA = slowLayout(store, 1);
    store.load(docB);
    const layoutB = slowLayout(store, 2);
    expect(layoutB.finish(true)).toMatchObject({ ok: true });
    expect(layoutA.finish(true)).toMatchObject({ ok: false, reason: 'stale' });
    expect(store.getState().doc.nodes).toEqual([{ id: 'fromB', x: 2, y: 0 }]);
    // The layout is part of the load: nothing to undo.
    expect(store.getState().canUndo).toBe(false);
  });

  it('guards a load too', () => {
    const store = createDiagramStore({ doc: FLOW });
    const v = store.getState().version;
    store.apply(LABEL_A);
    expect(store.load(doc({}), { ifVersion: v })).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('changes with every change to the document and never repeats', () => {
    const store = createDiagramStore({ doc: FLOW });
    const seen = new Set([store.getState().version]);
    const note = () => seen.add(store.getState().version);
    store.apply(LABEL_A);
    note();
    store.undo();
    note();
    store.redo();
    note();
    store.load(FLOW);
    note();
    expect(() =>
      store.transact(() => {
        store.apply(LABEL_A);
        throw new Error('no');
      })
    ).toThrow('no');
    note();
    expect(seen.size).toBe(6);
  });
});

describe('loading', () => {
  it('is a history boundary and clears the selection', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.apply(LABEL_A);
    store.apply(LABEL_A);
    store.undo();
    store.select(['a']);
    const log = record(store);
    const next = doc({ nodes: [{ id: 'a' }] });
    expect(store.load(next)).toBe(true);
    expect(store.getState()).toMatchObject({
      doc: next,
      selection: [],
      canUndo: false,
      canRedo: false,
    });
    expect(log).toEqual(['change:load:4', 'selection:', 'state:4']);
  });
});

describe('host changes', () => {
  it('are undoable like the user’s, and say where they came from', () => {
    const store = createDiagramStore({ doc: FLOW });
    const sources: string[] = [];
    store.onOps(e => sources.push(e.source));
    store.run(relabel, { id: 'b', label: 'user' });
    store.apply(LABEL_A);
    store.undo();
    expect(store.getState().doc.nodes[0]?.label).toBe('A');
    store.undo();
    store.redo();
    expect(sources).toEqual(['user', 'host', 'undo', 'undo', 'redo']);
  });
});

describe('transactions', () => {
  it('make one step of many batches and deliver events at the end', () => {
    const store = createDiagramStore({ doc: FLOW });
    const log = record(store);
    const value = store.transact(() => {
      store.apply(LABEL_A);
      store.transact(() => store.run(relabel, { id: 'b', label: 'B2' }));
      expect(log).toEqual([]);
      return 42;
    });
    expect(value).toBe(42);
    expect(log.filter(l => l.startsWith('ops'))).toEqual([
      'ops:host:1',
      'ops:user:2',
    ]);
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
    expect(store.getState().canUndo).toBe(false);
  });

  it('take everything back when the function throws', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.apply([{ op: 'update', id: 'd', set: { label: 'kept' } }]);
    store.undo();
    const before = store.getState();
    const log = record(store);
    expect(() =>
      store.transact(() => {
        store.apply(LABEL_A);
        store.select(['a']);
        throw new Error('stop');
      })
    ).toThrow('stop');
    const after = store.getState();
    expect(after.doc).toBe(before.doc);
    expect(after.selection).toBe(before.selection);
    expect(after.canRedo).toBe(true);
    expect(after.version).toBeGreaterThan(before.version);
    expect(log).toEqual([`state:${after.version}`]);
  });

  it('refuse undo, redo, load and gestures inside', () => {
    const store = createDiagramStore({ doc: FLOW });
    for (const f of [
      () => store.undo(),
      () => store.redo(),
      () => store.load(FLOW),
      () => store.gesture(),
    ] as (() => unknown)[])
      expect(() => store.transact(f)).toThrow(/inside a transaction/);
    expect(store.getState().doc).toBe(FLOW);
  });
});

describe('gestures', () => {
  it('make one step of many frames', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a']);
    const transient: boolean[] = [];
    store.onOps(e => transient.push(e.transient));
    const g = store.gesture();
    expect(store.getState().gesture).toBe(true);
    for (let i = 0; i < 50; i++) g.run(moveBy, { by: { x: 1, y: 2 } });
    expect(store.getState().canUndo).toBe(false);
    expect(g.commit()).toBe(true);
    expect(g.commit()).toBe(false);
    expect(store.getState()).toMatchObject({ gesture: false, canUndo: true });
    expect(store.getState().doc.nodes[0]).toMatchObject({ x: 50, y: 100 });
    expect(transient.every(Boolean)).toBe(true);
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
    expect(store.getState().canUndo).toBe(false);
  });

  it('change nothing when cancelled', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.apply(LABEL_A);
    store.undo();
    const start = JSON.stringify(store.getState().doc);
    const events: string[] = [];
    store.onOps(e => events.push(`${e.source}:${e.transient}`));
    const g = store.gesture();
    g.apply([{ op: 'update', id: 'b', set: { label: 'typing' } }]);
    g.apply([{ op: 'update', id: 'b', set: { label: 'typing more' } }]);
    expect(g.cancel()).toBe(true);
    expect(JSON.stringify(store.getState().doc)).toBe(start);
    expect(events).toEqual(['user:true', 'user:true', 'cancel:false']);
    // Nothing to undo, and the redo it found is still there.
    expect(store.getState()).toMatchObject({ canUndo: false, canRedo: true });
    expect(g.apply(LABEL_A)).toEqual({ ok: false, reason: 'closed' });
  });

  it('record nothing when they changed nothing', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.gesture().commit();
    expect(store.getState().canUndo).toBe(false);
  });

  it('are committed when forgotten: by the next gesture, undo or load', () => {
    const store = createDiagramStore({ doc: FLOW });
    const first = store.gesture();
    first.apply(LABEL_A);
    const second = store.gesture();
    expect(first.open).toBe(false);
    second.apply([{ op: 'update', id: 'b', set: { label: 'B2' } }]);
    // Undo ends the open gesture, then undoes it.
    store.undo();
    expect(second.open).toBe(false);
    expect(store.getState().doc.nodes[0]?.label).toBe('A2');
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
    const third = store.gesture();
    store.load(FLOW);
    expect(third.open).toBe(false);
    expect(third.commit()).toBe(false);
  });

  it('take in host changes made while open', () => {
    const store = createDiagramStore({ doc: FLOW });
    const g = store.gesture();
    g.apply(LABEL_A);
    store.apply([{ op: 'update', id: 'b', set: { label: 'host' } }]);
    g.commit();
    store.undo();
    expect(store.getState().doc).toEqual(FLOW);
  });
});

describe('an editor placing what the document left unplaced', () => {
  const PLACE: Op[] = [{ op: 'update', id: 'a', set: { x: 40, y: 80 } }];

  it('is reported with its own source, and makes no undo step', () => {
    const store = createDiagramStore({ doc: FLOW });
    const ops: string[] = [];
    const changes: string[] = [];
    store.onOps(e => ops.push(e.source));
    store.onChange(e => changes.push(e.source));
    const { version } = store.getState();
    store.apply(PLACE, { source: 'layout', merge: true, ifVersion: version });
    expect(ops).toEqual(['layout']);
    expect(changes).toEqual(['layout']);
    expect(store.getState().doc.nodes[0]).toMatchObject({ x: 40, y: 80 });
    // A load's first layout is part of the load: no step to undo.
    expect(store.getState().canUndo).toBe(false);
    // The next change carries the places.
    store.run(relabel, { id: 'b', label: 'B2' });
    expect(changes).toEqual(['layout', 'user']);
    expect(store.getState().doc.nodes[0]).toMatchObject({ x: 40, y: 80 });
  });

  it('keeps a copy built from the ops equal to the store', () => {
    const store = createDiagramStore({ doc: FLOW });
    let copy = FLOW;
    store.onOps(e => {
      const r = applyOps(copy, e.ops);
      if (r.ok) copy = r.doc;
    });
    store.apply(PLACE, { source: 'layout', merge: true });
    store.run(relabel, { id: 'b', label: 'B2' });
    expect(copy).toEqual(store.getState().doc);
  });
});

/* A stored step that no longer applies, which only a document changed
   outside the store's ops can make: here the step's ops are swapped for
   ones that cannot apply. */
describe('a stored step that cannot be applied', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Stored = { ops: readonly object[]; entry: { id: number } };
  const stacks = (store: DiagramStore) =>
    historyOf(store) as [Stored[], Stored[]];
  const ids = (list: readonly { id: number }[]) => list.map(s => s.id);

  /** A store with four steps, relabelling a, b, c and d in turn, and one
   *  undone, so both lists hold steps. */
  function fourSteps(): DiagramStore {
    const store = createDiagramStore({ doc: FLOW });
    for (const id of ['a', 'b', 'c', 'd'])
      store.run(relabel, { id, label: `${id}2` });
    store.undo();
    return store;
  }

  /** Makes the stored undo step `at` from the newest unappliable. */
  function spoil(store: DiagramStore, at: number): number {
    const undo = stacks(store)[0];
    const i = undo.length - 1 - at;
    const step = undo[i] as Stored;
    undo[i] = {
      ...step,
      ops: [{ op: 'update', id: 'gone', set: { label: 'x' } }],
    };
    return step.entry.id;
  }

  const labels = (store: DiagramStore) =>
    store
      .getState()
      .doc.nodes.map(n => n.label)
      .join();

  it('drops that step alone and leaves both lists standing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = fourSteps();
    const { history } = store.getState();
    const bad = spoil(store, 0);
    const before = store.getState().doc;
    expect(store.undo()).toBe(false);
    expect(store.getState().doc).toBe(before);
    const after = store.getState().history;
    expect(ids(after.undo)).toEqual(ids(history.undo).filter(id => id !== bad));
    expect(after.redo).toEqual(history.redo);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain(`undo step ${bad}`);
    expect(warn.mock.calls[0]?.[0]).toContain('[0]');
    expect(store.undo()).toBe(true);
    expect(labels(store)).toBe('a2,B,c2,D');
    expect(store.getState().history.redo).toHaveLength(2);
  });

  it('stops a goTo at that step, keeping the steps it applied before it', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = fourSteps();
    const bad = spoil(store, 1);
    expect(labels(store)).toBe('a2,b2,c2,D');
    expect(store.goTo(null)).toBe(false);
    expect(labels(store)).toBe('a2,b2,C,D');
    const { history } = store.getState();
    expect(history.undo).toHaveLength(1);
    expect(ids(history.undo)).not.toContain(bad);
    expect(history.redo).toHaveLength(2);
    expect(store.undo()).toBe(true);
    expect(labels(store)).toBe('A,b2,C,D');
  });

  it('puts a deleted last element back at the end when its list is shorter', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.apply([{ op: 'remove', id: 'd' }]);
    expect(store.apply([{ op: 'remove', id: 'c' }])).toMatchObject({
      ok: true,
    });
    stacks(store)[0].pop();
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'd']);
    expect(store.redo()).toBe(true);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
  });
});
