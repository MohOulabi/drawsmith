import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { runElk } from './elk-runner';
import type { ElkGraph, ElkInstance } from './elk-types';
import { layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

/* ELK in this thread answers in the turn of the event loop it was asked
   in, so a server that gives a page one task to render (Next's prerender
   with cacheComponents) sees a finished layout. */

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'x' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'ca', from: 'c', to: 'a' },
  ],
  groups: [{ id: 'g', label: 'G' }],
};
const SIZES = testSizes(DOC);

/** Whether `work` settles before a timer set as it starts fires. */
async function withinTurn(work: () => Promise<unknown>): Promise<boolean> {
  let done = false;
  const running = work().then(() => {
    done = true;
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  await running;
  return done;
}

describe('ELK in this thread', () => {
  it('lays out within the turn it was asked in', async () => {
    // The first layout loads ELK and the parts layout loads on demand.
    await layoutDoc(DOC, SIZES, { worker: false });
    expect(
      await withinTurn(() => layoutDoc(DOC, SIZES, { worker: false }))
    ).toBe(true);
  });

  it('gives what ELK gives through its own promises', async () => {
    const here = await layoutDoc(DOC, SIZES, { worker: false });
    const elk = new ELK();
    const throughPromises: ElkInstance = {
      layout: graph =>
        elk.layout(graph as never) as unknown as Promise<ElkGraph>,
    };
    const own = await layoutDoc(DOC, SIZES, { elk: throughPromises });
    expect(here).toEqual(own);
  });

  it('reports a graph ELK cannot lay out as a failure', async () => {
    const out = await runElk(
      {
        id: 'root',
        children: [{ id: 'a', width: 10, height: 10 }],
        edges: [{ id: 'e', sources: ['a'], targets: ['nowhere'] }],
      },
      { worker: false },
      []
    );
    expect(out).toMatchObject({ reason: 'failed' });
  });
});
