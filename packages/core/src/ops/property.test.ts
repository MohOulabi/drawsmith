import { describe, expect, it } from 'vitest';

import { mulberry32, validDoc } from '../coerce/test-docs';
import type { DiagramDoc } from '../model/types';
import { validateDoc } from '../schema/validate';
import { applyOps } from './apply';
import { OP_CODES } from './result';
import { randomBatch, sequenceDoc } from './test-ops';
import type { Op } from './types';

/* The promises applyOps makes, over generated documents and generated
   batches that mix every op, valid and not:

   - a batch that applies leaves a valid document;
   - its inverse gives back the original, deep-equal and byte for byte, and
     the inverse's own inverse gives back the result;
   - elements the batch did not touch are the same objects, with the same
     ids, and no element changes its id;
   - the input is never changed, and a refused batch returns it as it was;
   - the same input gives the same output. */

type El = { id: string };

function elements(doc: DiagramDoc): El[] {
  return [...doc.nodes, ...(doc.groups ?? []), ...doc.edges];
}

/** Ids an inverse names: everything the batch added, removed, moved or
 *  changed. */
function touched(inverse: Op[]): Set<string> {
  const ids = new Set<string>();
  for (const op of inverse) {
    if ('id' in op && typeof op.id === 'string') ids.add(op.id);
    for (const key of ['node', 'group', 'edge'] as const)
      if (key in op)
        ids.add((op as unknown as Record<string, El>)[key]?.id as string);
  }
  return ids;
}

function tryApply(doc: DiagramDoc, ops: unknown[]): DiagramDoc | undefined {
  const r = applyOps(doc, ops);
  return r.ok ? r.doc : undefined;
}

const stats = {
  applied: new Map<string, number>(),
  refused: new Map<string, number>(),
  batches: 0,
  okBatches: 0,
};

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function checkBatch(doc: DiagramDoc, ops: unknown[]): DiagramDoc {
  const before = JSON.stringify(doc);
  const result = applyOps(doc, ops);
  stats.batches++;
  // The input is never written.
  expect(JSON.stringify(doc)).toBe(before);
  // Deterministic: the same call gives the same bytes.
  expect(JSON.stringify(applyOps(doc, ops))).toBe(JSON.stringify(result));

  if (!result.ok) {
    bump(stats.refused, result.issue.code);
    expect(result.doc).toBe(doc);
    expect(OP_CODES).toContain(result.issue.code);
    expect(typeof result.issue.path).toBe('string');
    return doc;
  }
  stats.okBatches++;
  for (const op of ops) bump(stats.applied, (op as { op: string }).op);

  const valid = validateDoc(result.doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);

  // Untouched elements are shared, and ids are stable.
  const changed = touched(result.inverse);
  const after = new Map(elements(result.doc).map(e => [e.id, e]));
  const created = new Set(result.created.map(c => c.id));
  for (const el of elements(doc)) {
    if (!changed.has(el.id)) expect(after.get(el.id)).toBe(el);
  }
  const ids = new Set(elements(doc).map(e => e.id));
  for (const id of after.keys())
    expect(ids.has(id) || created.has(id)).toBe(true);

  // The inverse restores the input exactly, and its inverse redoes.
  const back = applyOps(result.doc, result.inverse);
  if (!back.ok)
    throw new Error(
      JSON.stringify({ issue: back.issue, ops, inverse: result.inverse })
    );
  expect(JSON.stringify(back.doc)).toBe(before);
  expect(back.doc).toEqual(doc);
  const redo = applyOps(back.doc, back.inverse);
  expect(redo.ok).toBe(true);
  if (redo.ok)
    expect(JSON.stringify(redo.doc)).toBe(JSON.stringify(result.doc));
  return result.doc;
}

function run(seed: number, makeDoc: (r: () => number) => DiagramDoc): void {
  const rand = mulberry32(seed);
  for (let d = 0; d < 40; d++) {
    let doc = makeDoc(rand);
    for (let b = 0; b < 12; b++)
      doc = checkBatch(doc, randomBatch(rand, doc, tryApply));
  }
}

// Hundreds of generated batches take a few seconds, more on a busy machine.
describe('applyOps over random documents and batches', {
  timeout: 60_000,
}, () => {
  it('generated documents of every field', () => run(1, r => validDoc(r, 14)));
  it('sequence diagrams, where message indices matter', () =>
    run(2, sequenceDoc));
  it('more sequence diagrams', () => run(3, sequenceDoc));
  it('larger generated documents', () => run(4, r => validDoc(r, 40)));

  it('gives the same bytes in every run and runtime', () => {
    // FNV-1a over every result of a fixed run, from fresh copies of the
    // input. Change the expected value only for a deliberate change in what
    // ops do, and say so in the commit.
    let h = 0x811c9dc5;
    const rand = mulberry32(99);
    for (let d = 0; d < 20; d++) {
      let doc = d % 2 ? sequenceDoc(rand) : validDoc(rand, 10);
      for (let b = 0; b < 8; b++) {
        const ops = randomBatch(rand, doc, tryApply);
        const copy = JSON.parse(JSON.stringify(doc)) as DiagramDoc;
        const r = applyOps(copy, JSON.parse(JSON.stringify(ops)));
        const text = JSON.stringify(r);
        for (let k = 0; k < text.length; k++)
          h = Math.imul(h ^ text.charCodeAt(k), 0x01000193) >>> 0;
        if (r.ok) doc = r.doc;
      }
    }
    expect(h.toString(16)).toBe('362e387e');
  });

  it('mixes every op and meets every refusal code it can', () => {
    for (const name of [
      'add',
      'connect',
      'update',
      'replace',
      'remove',
      'move',
      'group',
      'ungroup',
      'reorder',
      'document',
    ])
      expect(stats.applied.get(name) ?? 0, name).toBeGreaterThan(20);
    // `invalid-id` needs an id over 256 characters, which the generator does
    // not write; its own test covers it.
    for (const code of OP_CODES)
      if (code !== 'invalid-id')
        expect(stats.refused.get(code) ?? 0, code).toBeGreaterThan(0);
    expect(stats.okBatches).toBeGreaterThan(stats.batches / 4);
  });
});
