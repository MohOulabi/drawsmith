import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { layoutDoc } from './layout-doc';
import { geometryProblems } from './test-checks';
import { denseGraph, sparseGraph } from './test-graphs';
import { testSizes } from './test-sizes';

/* Layout time in this thread, the median of three runs after one to load
   ELK. On a recent laptop, in Node, a grouped 500-node sparse graph takes
   about 0.3 s and the 516-node dense one about 0.75 s. The bounds are
   several times that: they catch a change in kind, not noise. */

const clock = (globalThis as unknown as { performance: { now(): number } })
  .performance;

async function median(doc: DiagramDoc): Promise<number> {
  const sizes = testSizes(doc);
  const first = await layoutDoc(doc, sizes, { worker: false });
  if (!first.ok) throw new Error('not laid out');
  expect(geometryProblems(doc, first.geometry)).toEqual([]);
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = clock.now();
    await layoutDoc(doc, sizes, { worker: false });
    times.push(clock.now() - t);
  }
  return times.sort((a, b) => a - b)[1] as number;
}

describe('layout time', () => {
  it.each([
    [50, 500],
    [200, 1_000],
    [500, 2_000],
  ])(
    'a sparse %i-node graph lays out in under %i ms',
    async (n, bound) => {
      expect(await median(sparseGraph(n))).toBeLessThan(bound);
    },
    60_000
  );

  it('a dense 516-node graph lays out in under 5 s', async () => {
    expect(await median(denseGraph(516))).toBeLessThan(5_000);
  }, 120_000);
});
