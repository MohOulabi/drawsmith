import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../coerce/test-docs';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { createDiagramStore, type OpenStep } from '../store/store';
import { mergeArriving, startBase } from './merge';

// Corpus flowcharts written in line by line through the merge into a
// store's writing, with a person's edits between the lines. Undo every
// step of the person, and merge again as the editor does after an undo:
// the document is then, list order and all, the one the same text gives
// written in with nobody editing. Redo them all, and it is the document
// from before the undos.

const FILES = ['checkout-flow.mmd', 'ci-cd-pipeline.mmd', 'data-pipeline.mmd'];
const CORPUS = join(__dirname, '../../../../corpus/mermaid/flowchart');

const START: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'mine', label: 'Mine', x: -400, y: 0 }],
  edges: [],
};

const NONE: ReadonlySet<Id> = new Set();

/** A document as text with each object's keys in order, its lists as they
 *  are: a key a person's undone step put back may come before one the
 *  text wrote meanwhile, which means nothing, and a list's order does. */
function keyed(d: DiagramDoc): string {
  return JSON.stringify(d, (_, v: unknown) =>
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

/** True when the run reached the check: its writing was still in the
 *  history at the end. */
function replay(text: string, seed: number): boolean {
  const rand = mulberry32(seed);
  const int = (n: number) => Math.floor(rand() * n);
  const store = createDiagramStore({ doc: START });
  let base = startBase(START);
  let w: OpenStep | null = null;
  let last: DiagramDoc = START;
  let opened = START;
  let made = 0;
  const doc = () => store.getState().doc;

  function person(): void {
    const ids = doc().nodes.map(n => n.id);
    const id = ids[int(ids.length)] as Id;
    const r = int(7);
    if (r === 0)
      store.apply([
        { op: 'add', node: { id: `p${made++}`, label: 'P', x: 0, y: 900 } },
      ]);
    else if (r === 1)
      store.apply([{ op: 'update', id, set: { x: int(800), y: int(800) } }]);
    else if (r === 2)
      store.apply([{ op: 'update', id, set: { label: `Renamed ${made++}` } }]);
    else if (r === 3)
      store.apply([{ op: 'update', id, set: { style: { fill: '#336699' } } }]);
    else if (r === 4) store.apply([{ op: 'remove', id }]);
    else if (r === 5 ? store.undo() : store.redo()) {
      // The editor merges again after an undo or a redo that changed what
      // was written, with the text it has.
      if (w?.live) merge(last);
    }
  }

  function merge(arriving: DiagramDoc): void {
    const r = mergeArriving(doc(), arriving, base, {
      held: new Set(),
      named: w?.named() ?? new Set(),
    });
    base = r.base;
    if (r.ops.length === 0) return;
    if (!w) {
      opened = doc();
      w = store.stream();
    }
    expect(w.apply(r.ops).ok).toBe(true);
  }

  const lines = text.split('\n');
  for (let i = 1; i <= lines.length; i++) {
    const read = fromMermaid(lines.slice(0, i).join('\n'), { streaming: true });
    if (read.status === 'ok') {
      last = read.doc;
      merge(read.doc);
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
  for (let i = 0; i < steps; i++) expect(store.undo()).toBe(true);
  const named = writing.named();
  const again = mergeArriving(doc(), last, base, { held: NONE, named });
  expect(writing.apply(again.ops).ok).toBe(true);
  // The ids the person's steps name, less the writing's own, which those
  // steps name only because the person touched them.
  const own = new Set(again.base.ids.values());
  const alone = mergeArriving(opened, last, startBase(START), {
    held: NONE,
    named: new Set([...named].filter(id => !own.has(id))),
  });
  expect(keyed(doc())).toBe(keyed(applied(opened, alone.ops)));
  for (let i = 0; i < steps; i++) expect(store.redo()).toBe(true);
  expect(JSON.stringify(doc())).toBe(full);
  return true;
}

describe('corpus flowcharts written in while a person edits', () => {
  for (const file of FILES)
    it(`holds for ${file} over 200 seeded runs`, () => {
      const text = readFileSync(join(CORPUS, file), 'utf8');
      let checked = 0;
      for (let seed = 1; seed <= 200; seed++) {
        try {
          if (replay(text, seed)) checked++;
        } catch (error) {
          throw new Error(`seed ${seed}: ${(error as Error).message}`);
        }
      }
      expect(checked).toBeGreaterThan(150);
    });
});
