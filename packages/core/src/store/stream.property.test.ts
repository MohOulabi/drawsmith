import { describe, expect, it } from 'vitest';

import { mulberry32 } from '../coerce/test-docs';
import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import type { DiagramStore, OpenStep } from './store';
import { createDiagramStore } from './store';

// Take any mix of a writing's batches and a person's steps. Undo every step
// of the person: the document is then the one the same batches, as they
// were applied, give with no person. Redo them all, and it is the document
// from before the undos.
//
// The batches are made here as the merge makes them: they act only on what
// the writing wrote, leave out what the person deleted, skip a field group
// the person changed and every element an open gesture has recorded, and
// never remove an element something else refers to or a step above the
// writing names.

const START: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'p0', label: 'P0', x: 0, y: 0 },
    { id: 'p1', label: 'P1', x: 0, y: 200 },
  ],
  edges: [],
};

const COLORS = ['#336699', '#993366', '#669933'];

interface Wrote {
  label: string;
  x: number | undefined;
  color: string | undefined;
}

/**
 * A document's text with its lists in id order. A step puts an element
 * back at the place it had in its list, and the writing may have taken
 * out elements before that place meanwhile, so the order of a list can
 * differ where the order means nothing in a flowchart; every element and
 * every key must be the same, key order included.
 */
function sorted(d: DiagramDoc): string {
  const byId = <T extends { id: Id }>(list: readonly T[] = []) =>
    [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return JSON.stringify({
    ...d,
    nodes: byId(d.nodes),
    edges: byId(d.edges),
    ...(d.groups ? { groups: byId(d.groups) } : {}),
  });
}

function mix(seed: number): void {
  const rand = mulberry32(seed);
  const int = (n: number) => Math.floor(rand() * n);
  const pick = <T>(list: readonly T[]): T | undefined => list[int(list.length)];
  const store: DiagramStore = createDiagramStore({ doc: START });
  const streamed: (readonly Op[])[] = [];
  store.onOps(e => {
    if (e.source === 'stream') streamed.push(e.ops);
  });
  let w: OpenStep | null = null;
  /** The document when the writing opened: what the person did before
   *  lies beneath it. */
  let opened = START;
  const base = new Map<Id, Wrote>();
  const wroteLines = new Set<Id>();
  /** The fields, as `id:field`, a person's step ever set: the merge skips
   *  a field group a person changed even when they set it to what the
   *  writing had. */
  const personSet = new Set<string>();
  let made = 0;
  let mine = 0;
  const doc = () => store.getState().doc;
  const nodeOf = (id: Id) =>
    doc().nodes.find(n => n.id === id) as DiagramNode | undefined;

  /** Written nodes on the canvas that the writing may act on. */
  function free(): Id[] {
    const held = store.gestureIds();
    return [...base.keys()].filter(id => nodeOf(id) && !held.has(id));
  }

  /** Whether something other than the writing holds on to `id`. */
  function handled(id: Id): boolean {
    if (store.gestureIds().has(id)) return true;
    if (w?.named().has(id)) return true;
    return doc().edges.some(
      e => !wroteLines.has(e.id) && (e.from === id || e.to === id)
    );
  }

  function batch(): void {
    // A writing opened inside a drag would lie beneath that drag's step,
    // made of frames from before it: open it outside one.
    if (!w && store.getState().gesture) return;
    // An ended writing the person undid is over: nothing more lands.
    if (w && !w.live) return;
    const ops: Op[] = [];
    const kind = int(6);
    const ids = free();
    if (kind === 0 || ids.length < 2) {
      const id = `w${made++}`;
      const placed = rand() < 0.5;
      ops.push({
        op: 'add',
        node: {
          id,
          label: id,
          ...(placed ? { x: 400 + made * 40, y: 0 } : {}),
        },
      });
      base.set(id, {
        label: id,
        x: placed ? 400 + made * 40 : undefined,
        color: undefined,
      });
    } else if (kind === 1) {
      const a = pick(ids) as Id;
      const b = pick(ids) as Id;
      if (a !== b) {
        const id = `l${made++}`;
        ops.push({ op: 'add', edge: { id, from: a, to: b } });
        wroteLines.add(id);
      }
    } else {
      const id = pick(ids) as Id;
      const n = nodeOf(id) as DiagramNode;
      const was = base.get(id) as Wrote;
      if (
        kind === 2 &&
        n.label === was.label &&
        !personSet.has(`${id}:label`)
      ) {
        const label = `${id}-${made++}`;
        ops.push({ op: 'update', id, set: { label } });
        was.label = label;
      } else if (
        kind === 3 &&
        n.x === was.x &&
        n.x !== undefined &&
        !personSet.has(`${id}:x`)
      ) {
        const x = (n.x ?? 0) + 10;
        ops.push({ op: 'update', id, set: { x } });
        was.x = x;
      } else if (
        kind === 4 &&
        n.style?.color === was.color &&
        !personSet.has(`${id}:color`)
      ) {
        const color = pick(COLORS) as string;
        ops.push({ op: 'update', id, set: { style: { color } } });
        was.color = color;
      } else if (kind === 5 && !handled(id)) {
        ops.push({ op: 'remove', id });
        base.delete(id);
        for (const e of doc().edges)
          if (e.from === id || e.to === id) wroteLines.delete(e.id);
      }
    }
    if (ops.length === 0) return;
    if (!w) {
      opened = doc();
      w = store.stream();
    }
    const out = w.apply(ops);
    if (!out.ok)
      throw new Error(`batch refused: ${JSON.stringify({ ops, out })}`);
    // Places for written boxes that have none, as an editor writes them,
    // sometimes after the person did something in between.
    const unplaced = () =>
      doc().nodes.filter(
        n =>
          base.has(n.id) && n.x === undefined && !store.gestureIds().has(n.id)
      );
    if (unplaced().length === 0) return;
    if (rand() < 0.5 && !store.getState().gesture) person();
    const places: Op[] = unplaced().map(n => {
      const x = 1000 + int(500);
      (base.get(n.id) as Wrote).x = x;
      return { op: 'update', id: n.id, set: { x, y: 300 } } as Op;
    });
    if (places.length === 0) return;
    store.apply(places, {
      ifVersion: store.getState().version,
      merge: true,
      source: 'layout',
    });
  }

  function person(): void {
    const all = doc().nodes.map(n => n.id);
    const id = pick(all);
    const r = int(9);
    if (r === 0 || !id) {
      const p = `m${mine++}`;
      store.apply([
        { op: 'add', node: { id: p, label: p, x: -400, y: mine * 80 } },
      ]);
    } else if (r === 1) {
      personSet.add(`${id}:x`);
      store.apply([
        { op: 'update', id, set: { x: (nodeOf(id)?.x ?? 0) + 7, y: 5 } },
      ]);
    } else if (r === 2) {
      personSet.add(`${id}:label`);
      store.apply([{ op: 'update', id, set: { label: `mine ${mine++}` } }]);
    } else if (r === 3) {
      personSet.add(`${id}:color`);
      store.apply([
        { op: 'update', id, set: { style: { color: pick(COLORS) } } },
      ]);
    } else if (r === 4) store.apply([{ op: 'remove', id }]);
    else if (r === 5) {
      const to = pick(all) as Id;
      if (to !== id)
        store.apply([{ op: 'add', edge: { id: `e${mine++}`, from: id, to } }]);
    } else if (r === 6) store.undo();
    else if (r === 7) store.redo();
    else {
      // A drag, while a batch lands that skips what the drag holds.
      personSet.add(`${id}:x`);
      const g = store.gesture();
      g.apply([{ op: 'move', ids: [id], by: { x: 3, y: 3 } }]);
      batch();
      g.apply([{ op: 'move', ids: [id], by: { x: 3, y: 3 } }]);
      if (rand() < 0.5) g.commit();
      else g.cancel();
    }
  }

  for (let i = 0; i < 40; i++) {
    if (rand() < 0.45) batch();
    else person();
    const step = w as OpenStep | null;
    if (step?.open && rand() < 0.03) step.end();
  }
  const writing = w as OpenStep | null;
  if (!writing?.live) return;
  const full = JSON.stringify(doc());
  const steps = store
    .getState()
    .history.undo.findIndex(s => s.id === writing.id);
  expect(steps).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < steps; i++)
    if (!store.undo()) throw new Error(`undo ${i + 1} of ${steps} refused`);
  let alone = opened;
  for (const ops of streamed) {
    const r = applyOps(alone, ops);
    if (!r.ok)
      throw new Error(
        `a batch refused with no person: ${JSON.stringify({ ops, r })}`
      );
    alone = r.doc;
  }
  expect(sorted(doc())).toBe(sorted(alone));
  for (let i = 0; i < steps; i++)
    if (!store.redo()) throw new Error(`redo ${i + 1} of ${steps} refused`);
  expect(JSON.stringify(doc())).toBe(full);
}

describe("a writing beneath a person's steps", () => {
  it('holds over 3,000 seeded mixes of batches and steps', () => {
    for (let seed = 1; seed <= 3000; seed++) {
      try {
        mix(seed);
      } catch (error) {
        throw new Error(`seed ${seed}: ${(error as Error).message}`);
      }
    }
  }, 60_000);
});
