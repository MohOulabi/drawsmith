import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../coerce/test-docs';
import * as C from '../commands';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { createDiagramStore, type OpenStep } from '../store/store';
import { mergeArriving, startBase } from './merge';

// Every corpus file of the kinds of boxes with rows, of stacks and of
// trees written in line by line through the merge into a store's
// writing, with a person's edits between the lines: rows changed, added
// and deleted, boxes and cards moved, renamed and deleted. Undo every step
// of the person and merge again: the document is the one the same text
// gives written in with nobody editing, list order and rows included.
// Redo them all, and it is the document from before the undos.
//
// Lists are compared in order where order is meaning (boards, timelines
// and journeys). Elsewhere it is only paint order, and a reader that lists
// notes after every box means an element put back by undo after the
// neighbour it had may stand elsewhere than the text alone puts it, so
// those lists are compared by id. A box the text later opens as a frame is
// left alone by the person: one they touched stays a box while a step
// names it, which `merge.test.ts` holds.

/** The kinds whose lists are compared in order. */
const ORDERED = new Set(['journey', 'timeline', 'kanban']);

const KINDS = [
  'class',
  'er',
  'state',
  'requirement',
  'c4',
  'journey',
  'timeline',
  'kanban',
];
const CORPUS = join(__dirname, '../../../../corpus/mermaid');

const START: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'mine', label: 'Mine', x: -400, y: 0 }],
  edges: [],
};

const NONE: ReadonlySet<Id> = new Set();

const byId = (a: { id: Id }, b: { id: Id }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** A document as text with each object's keys sorted, and its lists as
 *  they are or, unless `ordered`, sorted by id. */
function keyed(d: DiagramDoc, ordered = true): string {
  const doc = ordered
    ? d
    : {
        ...d,
        nodes: [...d.nodes].sort(byId),
        edges: [...d.edges].sort(byId),
        ...(d.groups ? { groups: [...d.groups].sort(byId) } : {}),
      };
  return JSON.stringify(doc, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        )
      : v
  );
}

function applied(doc: DiagramDoc, ops: readonly Op[]): DiagramDoc {
  const r = applyOps(doc, ops);
  expect(r.ok).toBe(true);
  return r.ok ? r.doc : doc;
}

/** Where two documents differ, in words. */
function differ(got: DiagramDoc, want: DiagramDoc): string {
  const out: string[] = [];
  for (const list of ['nodes', 'edges', 'groups'] as const) {
    const g = (got[list] ?? []) as { id: Id }[];
    const w = (want[list] ?? []) as { id: Id }[];
    const gi = g.map(e => e.id).join(' ');
    const wi = w.map(e => e.id).join(' ');
    if (gi !== wi) out.push(`${list} order: got ${gi} want ${wi}`);
    for (const e of g) {
      const o = w.find(x => x.id === e.id);
      const a = keyed(e as never);
      const b = o ? keyed(o as never) : 'none';
      if (a !== b) out.push(`${e.id}: got ${a} want ${b}`);
    }
  }
  return out.join('\n') || 'document fields differ';
}

/** True when the run reached the check. */
function replay(text: string, seed: number, ordered: boolean): boolean {
  const rand = mulberry32(seed);
  const int = (n: number) => Math.floor(rand() * n);
  const store = createDiagramStore({ doc: START });
  let base = startBase(START);
  let w: OpenStep | null = null;
  let last: DiagramDoc = START;
  let opened = START;
  let made = 0;
  const doc = () => store.getState().doc;

  function rows(): void {
    const boxes = doc().nodes.filter(
      n => (n.compartments?.length ?? 0) > 0 && !frames.has(n.id)
    );
    const box = boxes[int(boxes.length)];
    if (!box?.compartments) return;
    const compartment = int(box.compartments.length);
    const count = box.compartments[compartment]?.length ?? 0;
    const row = count > 0 ? int(count) : undefined;
    const r = int(3);
    if (r === 0 && row !== undefined)
      store.run(C.removeRow, { id: box.id, compartment, row });
    else if (r === 1 && row !== undefined)
      store.run(C.setRow, {
        id: box.id,
        compartment,
        row,
        text: `changed ${made++}`,
      });
    else
      store.run(C.addRow, {
        id: box.id,
        compartment,
        row: row ?? -1,
        text: `added ${made++}`,
      });
  }

  function person(): void {
    const ids = doc()
      .nodes.map(n => n.id)
      .filter(id => !frames.has(id));
    const id = ids[int(ids.length)] as Id;
    const r = int(9);
    if (r === 0)
      store.apply([
        { op: 'add', node: { id: `p${made++}`, label: 'P', x: 0, y: 900 } },
      ]);
    else if (r === 1)
      store.apply([{ op: 'update', id, set: { x: int(800), y: int(800) } }]);
    else if (r === 2)
      store.apply([{ op: 'update', id, set: { label: `Renamed ${made++}` } }]);
    else if (r === 3) store.run(C.deleteElements, { ids: [id] });
    else if (r === 4 || r === 5) rows();
    else if (r === 6 || r === 7) {
      // The editor merges again after an undo or a redo that changed what
      // was written, with the text it has.
      if ((r === 6 ? store.undo() : store.redo()) && w?.live) merge(last, 0);
    } else
      store.apply([{ op: 'update', id, set: { style: { fill: '#336699' } } }]);
  }

  function merge(arriving: DiagramDoc, line: number): void {
    const r = mergeArriving(doc(), arriving, base, {
      held: new Set(),
      named: w?.named() ?? new Set(),
      actedOn: w?.named(false) ?? new Set(),
    });
    base = r.base;
    if (r.ops.length === 0) return;
    if (!w) {
      opened = doc();
      w = store.stream();
    }
    const out = w.apply(r.ops);
    if (!out.ok)
      throw new Error(`write at line ${line}: ${JSON.stringify(out)}`);
  }

  const lines = text.split('\n');
  const whole = fromMermaid(text);
  const frames = new Set(
    whole.status === 'ok' ? (whole.doc.groups ?? []).map(g => g.id) : []
  );
  for (let i = 1; i <= lines.length; i++) {
    const read = fromMermaid(lines.slice(0, i).join('\n'), { streaming: true });
    if (read.status === 'ok') {
      last = read.doc;
      merge(read.doc, i);
    }
    if (rand() < 0.4) person();
  }
  const writing = w as OpenStep | null;
  if (!writing?.live) return false;
  writing.end();
  const full = JSON.stringify(doc());
  const steps = store
    .getState()
    .history.undo.findIndex(s => s.id === writing.id);
  const undoAll = () => {
    for (let i = 0; i < steps; i++)
      if (!store.undo()) throw new Error(`undo ${i} of ${steps} refused`);
  };
  // Undone and redone, the person's steps give back the document.
  undoAll();
  for (let i = 0; i < steps; i++)
    if (!store.redo()) throw new Error(`redo ${i} of ${steps} refused`);
  if (JSON.stringify(doc()) !== full)
    throw new Error(`after redo: ${differ(doc(), JSON.parse(full))}`);
  // Undone and merged again, the text alone.
  undoAll();
  const named = writing.named();
  const again = mergeArriving(doc(), last, base, {
    held: NONE,
    named,
    actedOn: writing.named(false),
  });
  expect(writing.apply(again.ops).ok).toBe(true);
  const own = new Set(again.base.ids.values());
  const alone = mergeArriving(opened, last, startBase(START), {
    held: NONE,
    named: new Set([...named].filter(id => !own.has(id))),
  });
  const want = applied(opened, alone.ops);
  if (keyed(doc(), ordered) !== keyed(want, ordered))
    throw new Error(differ(doc(), want));
  return true;
}

describe('corpus files of every placed kind written in while a person edits', () => {
  for (const kind of KINDS)
    for (const file of readdirSync(join(CORPUS, kind)).filter(f =>
      f.endsWith('.mmd')
    ))
      it(`holds for ${kind}/${file} over 48 seeded runs`, () => {
        const text = readFileSync(join(CORPUS, kind, file), 'utf8');
        let checked = 0;
        for (let seed = 1; seed <= 48; seed++) {
          try {
            if (replay(text, seed, ORDERED.has(kind))) checked++;
          } catch (error) {
            throw new Error(`seed ${seed}: ${(error as Error).message}`);
          }
        }
        expect(checked).toBeGreaterThan(36);
      });
});
