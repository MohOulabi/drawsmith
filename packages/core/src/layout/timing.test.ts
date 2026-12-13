import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { fastestAsync } from '../schema/test-timing';
import { layoutDoc } from './layout-doc';
import { geometryProblems } from './test-checks';
import { denseGraph, sparseGraph } from './test-graphs';
import { testSizes } from './test-sizes';

/* Layout time in this thread, in CPU time, the fastest of up to three runs
   after one to load ELK (see schema/test-timing.ts). On a recent laptop, in
   Node, a grouped 500-node sparse graph takes about 0.3 s and the 516-node
   dense one about 0.75 s. The bounds are
   several times that: they catch a change in kind, not noise. The smallest
   graph runs first, before the engine's code is warm, so it has the same
   room as the next one: a shared two-core runner takes about half a second
   for it. */

/* A shared runner is slower than a laptop and uneven from run to run, so
   there the bounds are three times as wide. */
const ROOM = process.env.CI ? 3 : 1;

async function fastest(doc: DiagramDoc): Promise<number> {
  const sizes = testSizes(doc);
  const first = await layoutDoc(doc, sizes, { worker: false });
  if (!first.ok) throw new Error('not laid out');
  expect(geometryProblems(doc, first.geometry)).toEqual([]);
  return fastestAsync(() => layoutDoc(doc, sizes, { worker: false }), {
    runs: 3,
    cap: 10_000,
    warmUp: false,
  });
}

describe('layout time', () => {
  it.each([
    [50, 1_000],
    [200, 1_000],
    [500, 2_000],
  ])(
    'a sparse %i-node graph lays out in under %i ms',
    async (n, bound) => {
      expect(await fastest(sparseGraph(n))).toBeLessThan(bound * ROOM);
    },
    60_000
  );

  it('a dense 516-node graph lays out in under 5 s', async () => {
    expect(await fastest(denseGraph(516))).toBeLessThan(5_000 * ROOM);
  }, 120_000);
});
