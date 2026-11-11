import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { applyOps } from './apply';

/* Speed on large documents. On a recent laptop one op takes 1 to 3 ms
   (most of it indexing the document's ids) and the batch about 80 ms. The
   bounds are several times that, so they catch a change in kind (an op
   copying every element, a batch going quadratic), not noise. */

function large(n: number): DiagramDoc {
  const nodes = [];
  const edges = [];
  const groups = [];
  for (let g = 0; g < n / 100; g++)
    groups.push({ id: `g${g}`, label: `Group ${g}` });
  for (let i = 0; i < n; i++)
    nodes.push({
      id: `n${i}`,
      label: `Node ${i}`,
      x: (i % 100) * 160,
      y: Math.floor(i / 100) * 120,
      ...(i % 3 === 0 ? { group: `g${i % (n / 100)}` } : {}),
    });
  for (let i = 1; i < n; i++) {
    edges.push({ id: `e${i}`, from: `n${i - 1}`, to: `n${i}` });
    if (i % 2 === 0)
      edges.push({ id: `x${i}`, from: `n${i}`, to: `n${(i * 7) % n}` });
  }
  return { version: 1, nodes, edges, groups } as DiagramDoc;
}

// core compiles without DOM and Node types; the clock is there at run time.
const clock = (globalThis as unknown as { performance: { now(): number } })
  .performance;

function time(f: () => void, runs = 5): number {
  f();
  const times: number[] = [];
  for (let r = 0; r < runs; r++) {
    const t = clock.now();
    f();
    times.push(clock.now() - t);
  }
  return times.sort((a, b) => a - b)[Math.floor(runs / 2)] as number;
}

const DOC = large(5_000);

describe('timing on a 5,000-node document', () => {
  for (const [name, ops] of [
    ['update one node', [{ op: 'update', id: 'n2500', set: { label: 'x' } }]],
    ['remove one node and its edges', [{ op: 'remove', id: 'n2500' }]],
    ['move a group', [{ op: 'move', ids: ['g7'], by: { x: 10, y: 10 } }]],
    [
      'add and connect',
      [
        { op: 'add', node: { label: 'q' } },
        { op: 'connect', from: 'n1', to: 'n2' },
      ],
    ],
  ] as const)
    it(`${name}: under 15 ms`, () => {
      const ms = time(() => {
        const r = applyOps(DOC, ops as unknown as unknown[]);
        expect(r.ok).toBe(true);
      });
      expect(ms).toBeLessThan(15);
    });

  it('a batch of 1,000 mixed ops: under 500 ms', () => {
    const ops: unknown[] = [];
    for (let i = 0; i < 1_000; i++) {
      const k = (i * 37) % 4_900;
      const r = i % 5;
      if (r === 0)
        ops.push({
          op: 'add',
          node: { id: `new${i}`, label: 'New', x: 0, y: 0 },
        });
      else if (r === 1)
        ops.push({ op: 'connect', from: `n${k}`, to: `n${k + 3}` });
      else if (r === 2)
        ops.push({
          op: 'update',
          id: `n${k}`,
          set: { label: `L${i}`, style: { color: 'teal' } },
        });
      else if (r === 3)
        ops.push({ op: 'move', ids: [`n${k}`], by: { x: 5, y: 5 } });
      else ops.push({ op: 'remove', id: `x${2 * (1 + ((i * 13) % 2_400))}` });
    }
    let inverse: unknown[] = [];
    const ms = time(() => {
      const r = applyOps(DOC, ops);
      if (!r.ok) throw new Error(JSON.stringify(r.issue));
      inverse = r.inverse;
    }, 3);
    expect(inverse.length).toBeGreaterThanOrEqual(1_000);
    expect(ms).toBeLessThan(500);
  });
});
