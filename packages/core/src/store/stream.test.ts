import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import type { Op } from '../ops/types';
import type { DiagramStore, OpenStep } from './store';
import { createDiagramStore } from './store';

// Text that arrives while a person edits is one step of the history,
// beneath every step the person makes while it is open. These tests drive
// the store's open step with batches they make themselves, which leave out
// what the person deleted and skip what an open gesture has recorded, as
// the merge does.

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

const node = (id: Id, extra: Partial<DiagramNode> = {}): Op => ({
  op: 'add',
  node: { id, label: id.toUpperCase(), x: 0, y: 0, ...extra },
});
const line = (id: Id, from: Id, to: Id): Op => ({
  op: 'add',
  edge: { id, from, to },
});
const set = (id: Id, fields: Record<string, unknown>): Op => ({
  op: 'update',
  id,
  set: fields,
});

function open(doc: DiagramDoc = EMPTY, limit?: number) {
  const store = createDiagramStore({
    doc,
    ...(limit !== undefined ? { historyLimit: limit } : {}),
  });
  const get = (id: Id) =>
    store.getState().doc.nodes.find(n => n.id === id) as
      | (DiagramNode & Record<string, unknown>)
      | undefined;
  const ids = () => store.getState().doc.nodes.map(n => n.id);
  const lines = () => store.getState().doc.edges.map(e => e.id);
  const names = () =>
    store
      .getState()
      .history.undo.map(s =>
        s.writing ? 'writing' : s.name.command === 'stream' ? 'wrote' : 'step'
      );
  return { store, get, ids, lines, names };
}

/** A writing opened with its first batch. */
function write(store: DiagramStore, ops: readonly Op[]): OpenStep {
  const w = store.stream();
  expect(w.apply(ops).ok).toBe(true);
  return w;
}

describe('the step of a writing', () => {
  it('opens with its first batch, beneath the person, and ends with a name', () => {
    const { store, ids, names } = open();
    const w = write(store, [node('a'), node('b')]);
    expect(store.getState().streaming).toBe(true);
    expect(store.getState().canUndo).toBe(false);
    expect(names()).toEqual(['writing']);
    expect(store.getState().history.undo[0]).toMatchObject({
      id: w.id,
      name: { command: 'stream' },
      writing: 'open',
    });
    store.apply([node('p', { x: 500 })]);
    expect(names()).toEqual(['step', 'writing']);
    expect(store.getState().canUndo).toBe(true);
    w.apply([node('c')]);
    expect(ids()).toEqual(['a', 'b', 'p', 'c']);
    // Undo takes the person's step; at the writing it stops.
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(store.getState().canUndo).toBe(false);
    expect(store.undo()).toBe(false);
    expect(ids()).toEqual(['a', 'b', 'c']);
    const entry = store.getState().history.undo[0];
    w.end();
    expect(store.getState().streaming).toBe(false);
    const ended = store.getState().history.undo[0];
    expect(ended).not.toBe(entry);
    expect(ended).toEqual({ id: w.id, name: { command: 'stream', value: 3 } });
    expect(store.getState().canUndo).toBe(true);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual([]);
    expect(w.live).toBe(false);
    expect(store.redo()).toBe(true);
    expect(ids()).toEqual(['a', 'b', 'c']);
    // The person's step was undone before the end and is still there.
    expect(store.redo()).toBe(true);
    expect(ids()).toEqual(['a', 'b', 'p', 'c']);
  });

  it('is taken off the history when it wrote nothing', () => {
    const { store, names } = open();
    const w = store.stream();
    expect(names()).toEqual(['writing']);
    w.end();
    expect(names()).toEqual([]);
    expect(w.live).toBe(false);
    expect(w.apply([node('a')])).toEqual({ ok: false, reason: 'closed' });
  });

  it('emits its batches from stream, never transient, during a drag too', () => {
    const { store } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    const events: string[] = [];
    store.onOps(e => events.push(`${e.source}:${e.transient}`));
    const changes: string[] = [];
    store.onChange(e => changes.push(e.source));
    const w = write(store, [node('a', { x: 300 })]);
    const g = store.gesture();
    g.apply([{ op: 'move', ids: ['p'], by: { x: 5, y: 0 } }]);
    w.apply([set('a', { label: 'Aa' })]);
    g.commit();
    expect(events).toEqual(['stream:false', 'user:true', 'stream:false']);
    expect(changes).toEqual(['stream', 'user', 'stream']);
  });

  it('keeps the redo list, and a step redone lands above it (N10)', () => {
    const { store, get, names } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    store.apply([set('p', { x: 40 })]);
    store.undo();
    expect(get('p')?.x).toBe(0);
    expect(store.getState().canRedo).toBe(true);
    const w = write(store, [node('a', { x: 300 })]);
    w.apply([node('b', { x: 600 })]);
    expect(store.getState().canRedo).toBe(true);
    expect(store.redo()).toBe(true);
    expect(get('p')?.x).toBe(40);
    expect(names()).toEqual(['step', 'writing']);
    w.end();
    expect(store.undo()).toBe(true);
    expect(get('p')?.x).toBe(0);
    expect(get('a')).toBeDefined();
    expect(store.undo()).toBe(true);
    expect(get('a')).toBeUndefined();
    expect(get('p')?.x).toBe(0);
  });
});

describe('what the history above a writing names (finding 3)', () => {
  it('case A: a node the person added and deleted is named, and comes back', () => {
    const { store, ids } = open();
    const w = write(store, [node('a')]);
    store.apply([node('n1', { x: 400 })]);
    store.apply([{ op: 'remove', id: 'n1' }]);
    expect(w.named().has('n1')).toBe(true);
    // The writing takes another id for its n1.
    w.apply([node('n7', { label: 'From the text' })]);
    expect(ids()).toEqual(['a', 'n7']);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'n1', 'n7']);
    expect(w.named().has('n1')).toBe(true);
    // Through redo: add n1, undo it, and the redo list names it.
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'n7']);
    expect(store.getState().canUndo).toBe(false);
    expect(w.named().has('n1')).toBe(true);
    w.apply([node('n8')]);
    expect(store.redo()).toBe(true);
    expect(ids()).toEqual(['a', 'n1', 'n7', 'n8']);
  });

  it('case B: a line undone names its end on the redo list', () => {
    const { store, lines, get } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    const w = write(store, [node('x', { x: 300 })]);
    store.apply([line('px', 'p', 'x')]);
    expect(w.named().has('x')).toBe(false);
    store.undo();
    expect(lines()).toEqual([]);
    expect(w.named()).toEqual(new Set(['px', 'p', 'x']));
    // The writing keeps x, so redo applies.
    w.apply([node('y', { x: 600 })]);
    expect(store.redo()).toBe(true);
    expect(lines()).toEqual(['px']);
    // A new edit clears the redo list: nothing names x then.
    store.undo();
    store.apply([set('p', { label: 'Mine' })]);
    expect(w.named().has('x')).toBe(false);
    expect(get('p')?.label).toBe('Mine');
  });

  it('the field case: a rename undone names its box, and redo sets only the label', () => {
    const { store, get } = open();
    const w = write(store, [node('x', { shape: 'rect' })]);
    store.apply([set('x', { label: 'Mine' })]);
    store.undo();
    expect(get('x')?.label).toBe('X');
    expect(w.named().has('x')).toBe(true);
    w.apply([set('x', { shape: 'round' })]);
    expect(store.redo()).toBe(true);
    expect(get('x')).toMatchObject({ label: 'Mine', shape: 'round' });
    expect(store.undo()).toBe(true);
    expect(get('x')).toMatchObject({ label: 'X', shape: 'round' });
  });

  it('case C: a nudge right and left names the box twice', () => {
    const { store, get } = open();
    const w = write(store, [node('x', { x: 100 })]);
    store.apply([set('x', { x: 110 })]);
    store.apply([set('x', { x: 100 })]);
    expect(get('x')?.x).toBe(100);
    expect(w.named().has('x')).toBe(true);
    expect(store.undo()).toBe(true);
    expect(get('x')?.x).toBe(110);
    expect(store.undo()).toBe(true);
    expect(get('x')?.x).toBe(100);
  });
});

describe('layout writes (R3, R4)', () => {
  it('finding 4: a batch between the person and the drawing puts both places in the writing', () => {
    const { store, get, ids, names } = open();
    const w = write(store, [node('a', { x: 0 })]);
    store.apply([{ op: 'add', node: { id: 'p', label: 'P' } }]);
    const version = store.getState().version;
    const step = store.getState().history.undo[0];
    // A batch lands; the person's step keeps its claim to be the newest.
    w.apply([{ op: 'add', node: { id: 'b', label: 'B' } }]);
    expect(store.getState().version).toBe(version + 1);
    expect(store.getState().history.undo[0]).toBe(step);
    const out = store.apply(
      [set('b', { x: 200, y: 0 }), set('p', { x: 400, y: 0 })],
      { ifVersion: store.getState().version, merge: true, source: 'layout' }
    );
    expect(out.ok && out.version).toBe(store.getState().version);
    expect(names()).toEqual(['step', 'writing']);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'b']);
    expect(get('b')).toMatchObject({ x: 200, y: 0 });
    w.end();
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual([]);
  });

  it('finding 4, the other order: the written boxes go into the writing and the person keeps theirs', () => {
    const { store, get, ids, names } = open();
    const w = write(store, [{ op: 'add', node: { id: 'b', label: 'B' } }]);
    store.apply([{ op: 'add', node: { id: 'p', label: 'P' } }]);
    const events: string[] = [];
    store.onOps(e => events.push(e.source));
    const out = store.apply(
      [set('b', { x: 200, y: 0 }), set('p', { x: 400, y: 0 })],
      { ifVersion: store.getState().version, merge: true, source: 'layout' }
    );
    // One apply, one result with the last version, two events together.
    expect(out.ok && out.version).toBe(store.getState().version);
    expect(events).toEqual(['stream', 'layout']);
    expect(names()).toEqual(['step', 'writing']);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['b']);
    expect(get('b')).toMatchObject({ x: 200, y: 0 });
    w.end();
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual([]);
  });

  it('a second canvas writing the same places splits them the same way', () => {
    const { store, names } = open();
    const w = write(store, [{ op: 'add', node: { id: 'b', label: 'B' } }]);
    const at = store.getState().version;
    const layout = { merge: true, source: 'layout' as const };
    expect(
      store.apply([set('b', { x: 1, y: 2 })], { ...layout, ifVersion: at }).ok
    ).toBe(true);
    // The second write was worked out at the same version: stale.
    expect(
      store.apply([set('b', { x: 1, y: 2 })], { ...layout, ifVersion: at })
    ).toMatchObject({ ok: false, reason: 'stale' });
    expect(names()).toEqual(['writing']);
    w.end();
  });

  it('a write worked out before a batch is stale, so it never joins the wrong step', () => {
    const { store, get } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0, w: 100, h: 40 }],
      edges: [],
    });
    const w = write(store, [node('a', { x: 300 })]);
    store.apply([set('p', { w: 200 })]);
    const before = store.getState().version;
    w.apply([node('b', { x: 600 })]);
    expect(
      store.apply([set('a', { x: 400 })], { ifVersion: before, merge: true })
    ).toMatchObject({ ok: false, reason: 'stale' });
    expect(get('a')?.x).toBe(300);
  });

  it('a layout write an hour after the end, after a person command, joins the person', () => {
    const { store, ids, names } = open();
    const w = write(store, [node('a', { x: 0 })]);
    w.end();
    store.apply([{ op: 'add', node: { id: 'p', label: 'P' } }]);
    store.apply([set('p', { x: 300, y: 0 })], {
      ifVersion: store.getState().version,
      merge: true,
      source: 'layout',
    });
    expect(names()).toEqual(['step', 'wrote']);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a']);
  });

  it('a layout write on what a writing added goes into it, an hour later too (region corner)', () => {
    const { store, get, names } = open();
    const w = write(store, [
      { op: 'add', group: { id: 'r', layout: { name: 'radial' } } },
    ]);
    store.apply([set('r', { x: 10, y: 20, w: 100, h: 80 })], {
      ifVersion: store.getState().version,
      merge: true,
      source: 'layout',
    });
    expect(names()).toEqual(['writing']);
    w.end();
    expect(store.getState().doc.groups?.[0]).toMatchObject({ x: 10, y: 20 });
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.groups ?? []).toEqual([]);
    expect(get('r')).toBeUndefined();
  });

  it('the place of a written box an undo put back goes into the writing, though no batch touched it since', () => {
    const { store, get, ids, names } = open();
    const unplaced = (id: Id): Op => ({
      op: 'add',
      node: { id, label: id.toUpperCase() },
    });
    const w = write(store, [unplaced('b')]);
    store.apply([{ op: 'remove', id: 'b' }]);
    expect(w.apply([unplaced('c')]).ok).toBe(true);
    // The editor places c; then the person takes back deleting b.
    store.apply([set('c', { x: 300, y: 0 })], {
      ifVersion: store.getState().version,
      merge: true,
      source: 'layout',
    });
    expect(store.undo()).toBe(true);
    expect(get('b')).toMatchObject({ id: 'b' });
    expect(get('b')?.x).toBeUndefined();
    const out = store.apply([set('b', { x: 100, y: 0 })], {
      ifVersion: store.getState().version,
      merge: true,
      source: 'layout',
    });
    expect(out.ok).toBe(true);
    expect(names()).toEqual(['writing']);
    // The writing goes on to move b, which is its own box with its place.
    expect(w.apply([set('b', { x: 110 })]).ok).toBe(true);
    w.end();
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual([]);
  });

  it('during an open gesture the writing part is not absorbed, and cancel leaves it', () => {
    const { store, get } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    const w = write(store, [{ op: 'add', node: { id: 'b', label: 'B' } }]);
    const g = store.gesture();
    g.apply([{ op: 'move', ids: ['p'], by: { x: 50, y: 0 } }]);
    store.apply([set('b', { x: 200, y: 0 })], {
      ifVersion: store.getState().version,
      merge: true,
      source: 'layout',
    });
    expect(store.gestureIds()).toEqual(new Set(['p']));
    g.cancel();
    expect(get('p')?.x).toBe(0);
    expect(get('b')).toMatchObject({ x: 200, y: 0 });
    w.end();
    expect(store.undo()).toBe(true);
    expect(get('b')).toBeUndefined();
  });
});

describe('a gesture while batches land (second review, finding 1)', () => {
  const frame = (): DiagramDoc => ({ version: 1, nodes: [], edges: [] });
  function framed() {
    const s = open(frame());
    const w = write(s.store, [
      { op: 'add', group: { id: 'F', label: 'Frame' } },
      ...['M1', 'M2', 'M3', 'M4', 'M5'].map((id, i) =>
        node(id, { label: id === 'M3' ? 'Pay' : id, x: i * 150, group: 'F' })
      ),
    ]);
    return { ...s, w };
  }

  it('a dragged frame records its members, so a rewording waits and lands after', () => {
    const { store, get, w } = framed();
    const g = store.gesture();
    g.apply([{ op: 'move', ids: ['F'], by: { x: 30, y: 0 } }]);
    // F has no bounds of its own: the move changes its members alone.
    expect(store.gestureIds()).toEqual(new Set(['M1', 'M2', 'M3', 'M4', 'M5']));
    // The batch skips M3, which the gesture holds.
    g.apply([{ op: 'move', ids: ['F'], by: { x: 30, y: 0 } }]);
    expect(get('M3')).toMatchObject({ label: 'Pay', x: 360 });
    g.commit();
    expect(store.gestureIds().size).toBe(0);
    w.apply([set('M3', { label: 'Checkout' })]);
    expect(get('M3')).toMatchObject({ label: 'Checkout', x: 360 });
    expect(store.undo()).toBe(true);
    expect(get('M3')).toMatchObject({ label: 'Checkout', x: 300 });
    expect(store.redo()).toBe(true);
    expect(get('M3')).toMatchObject({ label: 'Checkout', x: 360 });
  });

  it('Escape puts the frame back, and the rewording lands at once after', () => {
    const { store, get, w } = framed();
    const g = store.gesture();
    g.apply([{ op: 'move', ids: ['F'], by: { x: 30, y: 0 } }]);
    w.apply([node('other', { x: 900 })]);
    expect(store.getState().canRedo).toBe(false);
    g.cancel();
    expect(get('M3')).toMatchObject({ label: 'Pay', x: 300 });
    expect(get('other')).toBeDefined();
    w.apply([set('M3', { label: 'Checkout' })]);
    expect(get('M3')).toMatchObject({ label: 'Checkout', x: 300 });
    expect(store.getState().canUndo).toBe(false);
  });

  it('a cancelled drag puts the redo list back as it was when it opened', () => {
    const { store, get, w } = framed();
    store.apply([set('M1', { label: 'Mine' })]);
    store.undo();
    const g = store.gesture();
    g.apply([{ op: 'move', ids: ['M2'], by: { x: 10, y: 0 } }]);
    w.apply([node('z', { x: 900 })]);
    g.cancel();
    expect(store.getState().canRedo).toBe(true);
    expect(get('z')).toBeDefined();
    expect(store.redo()).toBe(true);
    expect(get('M1')?.label).toBe('Mine');
  });
});

describe('style one key deep (second review, finding 2)', () => {
  it('a red fill undone after the writing gave a colour leaves the colour', () => {
    const { store, get } = open();
    const w = write(store, [node('a')]);
    store.apply([set('a', { style: { fill: '#ff0000' } })]);
    w.apply([set('a', { style: { fill: '#ff0000', color: '#333333' } })]);
    expect(get('a')?.style).toEqual({ fill: '#ff0000', color: '#333333' });
    expect(store.undo()).toBe(true);
    expect(get('a')?.style).toEqual({ color: '#333333' });
    expect(store.redo()).toBe(true);
    expect(get('a')?.style).toEqual({ color: '#333333', fill: '#ff0000' });
    w.end();
    // The fill's step is on top: its undo leaves the colour, then the
    // writing's undo takes the box.
    expect(store.undo()).toBe(true);
    expect(get('a')?.style).toEqual({ color: '#333333' });
    expect(store.undo()).toBe(true);
    expect(get('a')).toBeUndefined();
  });

  it("a writing that sets a key on the person's box puts back only that key", () => {
    const { store, get } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    const w = write(store, [set('p', { style: { color: '#333333' } })]);
    store.apply([set('p', { style: { color: '#333333', fill: '#ff0000' } })]);
    w.end();
    // Two steps: the person's on top.
    store.undo();
    expect(get('p')?.style).toEqual({ color: '#333333' });
    store.undo();
    expect(get('p')).toEqual({ id: 'p', label: 'P', x: 0, y: 0 });
  });
});

describe('a slider worked while batches land (second review, finding 5)', () => {
  it('joins the step on top by merge, so undo takes back the whole drag', () => {
    const { store, get } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0, w: 100, h: 40 }],
      edges: [],
    });
    const w = write(store, [node('a', { x: 300 })]);
    store.apply([set('p', { w: 110 })]);
    const t = store.getState().history.undo[0];
    for (let i = 2; i <= 6; i++) {
      w.apply([node(`s${i}`, { x: 300 + i * 100 })]);
      expect(store.getState().history.undo[0]).toBe(t);
      const out = store.apply([set('p', { w: 100 + i * 10 })], {
        merge: true,
        ifVersion: store.getState().version,
      });
      expect(out.ok).toBe(true);
    }
    expect(store.getState().history.undo.length).toBe(2);
    expect(store.undo()).toBe(true);
    expect(get('p')?.w).toBe(100);
    expect(store.getState().doc.nodes.length).toBe(7);
  });
});

describe('going to a step (second review, finding 6)', () => {
  it("goTo the writing undoes the person's steps and the writing goes on", () => {
    const { store, ids, names } = open();
    const w = write(store, [node('a')]);
    store.apply([node('p1', { x: 100 })]);
    store.apply([node('p2', { x: 200 })]);
    store.apply([node('p3', { x: 300 })]);
    expect(store.goTo(w.id)).toBe(true);
    expect(ids()).toEqual(['a']);
    expect(names()).toEqual(['writing']);
    expect(w.open).toBe(true);
    expect(w.apply([node('b')]).ok).toBe(true);
    expect(ids()).toEqual(['a', 'b']);
  });

  it('goTo beneath the writing ends it and undoes it with what lies above', () => {
    const { store, ids } = open({
      version: 1,
      nodes: [{ id: 'old', label: 'Old', x: 0, y: 0 }],
      edges: [],
    });
    store.apply([set('old', { label: 'Older' })]);
    const before = store.getState().history.undo[0]?.id as number;
    const w = write(store, [node('a', { x: 300 })]);
    store.apply([node('p', { x: 600 })]);
    expect(store.goTo(before)).toBe(true);
    expect(w.open).toBe(false);
    expect(w.live).toBe(false);
    expect(store.getState().streaming).toBe(false);
    expect(ids()).toEqual(['old']);
    expect(store.getState().history.redo.length).toBe(2);
    expect(store.goTo(null)).toBe(true);
    expect(store.getState().doc.nodes[0]?.label).toBe('Old');
    // Redo brings all of it back.
    expect(store.goTo(store.getState().history.redo.at(-1)?.id ?? -1)).toBe(
      true
    );
    expect(ids()).toEqual(['old', 'a', 'p']);
  });
});

describe('undo, batch, redo (N1)', () => {
  it("redo puts back the person's place and the next undo the slid one", () => {
    const { store, get } = open();
    const w = write(store, [node('x', { x: 100 })]);
    store.apply([set('x', { x: 500 })]);
    store.undo();
    expect(get('x')?.x).toBe(100);
    // The keeper slides x a little; it may, since it equals what was written.
    w.apply([set('x', { x: 120 })]);
    store.redo();
    expect(get('x')?.x).toBe(500);
    store.undo();
    expect(get('x')?.x).toBe(120);
  });
});

describe('a stop, then a slow host (N3)', () => {
  it('everything written goes once the person undoes their steps and the writing', () => {
    const { store, ids } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    const w = write(store, [node('a', { x: 300 }), node('b', { x: 600 })]);
    store.apply([set('p', { label: 'Mine' })]);
    w.stop();
    expect(store.getState().streaming).toBe(false);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['p']);
    expect(store.getState().doc.nodes[0]?.label).toBe('P');
    expect(w.apply([node('c')])).toEqual({ ok: false, reason: 'closed' });
  });
});

describe('after the end (findings 5 and 6)', () => {
  it('a batch after the end lands in the writing, and its undo takes it', () => {
    const { store, ids, lines, names } = open();
    const w = write(store, [
      node('a'),
      node('b', { x: 200 }),
      node('c', { x: 400 }),
    ]);
    store.apply([{ op: 'remove', id: 'b' }]);
    w.apply([line('ac', 'a', 'c')]);
    w.end();
    expect(ids()).toEqual(['a', 'c']);
    store.undo();
    expect(ids()).toEqual(['a', 'b', 'c']);
    // The lines to b land late, into the writing.
    expect(w.apply([line('ab', 'a', 'b'), line('bc', 'b', 'c')]).ok).toBe(true);
    expect(lines()).toEqual(['ac', 'ab', 'bc']);
    expect(names()).toEqual(['wrote']);
    expect(store.getState().history.undo[0]?.name.value).toBe(6);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual([]);
    expect(lines()).toEqual([]);
  });
});

describe('the limit (R7)', () => {
  it('120 steps during one writing over 30 older: the older go first and the writing stays', () => {
    const { store } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    for (let i = 0; i < 30; i++) store.apply([set('p', { x: i + 1 })]);
    const w = write(store, [node('a', { x: 500 })]);
    for (let i = 0; i < 120; i++) store.apply([set('p', { y: i + 1 })]);
    const undo = store.getState().history.undo;
    expect(undo.length).toBe(101);
    expect(undo.at(-1)?.id).toBe(w.id);
    expect(store.getState().history.dropped).toBe(50);
    w.end();
    // Counted now: the oldest step goes, which is the writing itself.
    expect(store.getState().history.undo.length).toBe(100);
    expect(store.getState().history.undo.some(s => s.id === w.id)).toBe(false);
    expect(w.live).toBe(false);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['p', 'a']);
  });

  it('with a limit of 0 the writing is kept while open and dropped at its end', () => {
    const { store, ids } = open(EMPTY, 0);
    const w = write(store, [node('a')]);
    expect(store.getState().history.undo.length).toBe(1);
    store.apply([node('p', { x: 300 })]);
    expect(store.getState().history.undo.length).toBe(1);
    w.end();
    expect(store.getState().history.undo).toEqual([]);
    expect(ids()).toEqual(['a', 'p']);
  });
});

describe('a load, and the selection', () => {
  it('a load ends the writing and empties both lists', () => {
    const { store } = open();
    const w = write(store, [node('a')]);
    store.load(EMPTY);
    expect(w.open).toBe(false);
    expect(w.live).toBe(false);
    expect(store.getState().streaming).toBe(false);
    expect(store.getState().history.undo).toEqual([]);
  });

  it('undo and redo of a writing leave the selection, and ids that are gone leave it', () => {
    const { store } = open({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 0, y: 0 }],
      edges: [],
    });
    store.select(['p']);
    const w = write(store, [node('a', { x: 300 })]);
    w.end();
    store.select(['a', 'p']);
    store.undo();
    expect(store.getState().selection).toEqual(['p']);
    store.select([]);
    store.redo();
    expect(store.getState().selection).toEqual([]);
    store.select(['p']);
    store.undo();
    expect(store.getState().selection).toEqual(['p']);
  });

  it('two writings at once each stand beneath the steps made after them', () => {
    const { store, ids, names } = open();
    const one = write(store, [node('a')]);
    store.apply([node('p', { x: 300 })]);
    const two = write(store, [node('b', { x: 600 })]);
    expect(names()).toEqual(['writing', 'step', 'writing']);
    one.apply([node('c', { x: 900 })]);
    two.end();
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'p', 'c']);
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual(['a', 'c']);
    expect(store.undo()).toBe(false);
    one.end();
    expect(store.undo()).toBe(true);
    expect(ids()).toEqual([]);
  });
});

describe("the document's own fields", () => {
  it("are put back to their first values by the writing's undo", () => {
    const { store } = open();
    const w = write(store, [
      {
        op: 'document',
        set: {
          direction: 'LR',
          notation: { name: 'mermaid', type: 'flowchart' },
        },
      },
      node('a'),
    ]);
    w.end();
    expect(store.getState().doc.direction).toBe('LR');
    store.undo();
    expect(store.getState().doc).toEqual(EMPTY);
    store.redo();
    expect(store.getState().doc.direction).toBe('LR');
  });
});
