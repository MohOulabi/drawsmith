import { describe, expect, it } from 'vitest';

import * as C from '../commands';
import type { Command } from '../commands/types';
import { cpuNow } from '../schema/test-timing';
import { createDiagramStore } from './store';
import { largeDoc } from './test-large';

/* One command on a 5,000-node document, through the store (context, ops,
   history, events, selection), then its undo. On a recent laptop a command
   on one element takes a few milliseconds, most of it indexing the new
   document's ids, and moving every node about 25 ms. Times are CPU time,
   the fastest of several runs (see test-timing.ts). The bounds are several
   times that: they catch a change in kind, not noise. */

const DOC = largeDoc(5_000);
const ALL = DOC.nodes.map(n => n.id);

function timed<A>(command: Command<A>, args: A): { run: number; undo: number } {
  let run = Number.POSITIVE_INFINITY;
  let undo = Number.POSITIVE_INFINITY;
  const start = Date.now();
  // At most seven runs, and none started after two seconds.
  for (let i = 0; i < 7 && (i < 1 || Date.now() - start < 2_000); i++) {
    const store = createDiagramStore({ doc: DOC });
    store.onOps(() => {});
    const t0 = cpuNow();
    expect(store.run(command, args)).toMatchObject({ changed: true });
    const t1 = cpuNow();
    expect(store.undo()).toBe(true);
    const t2 = cpuNow();
    run = Math.min(run, t1 - t0);
    undo = Math.min(undo, t2 - t1);
  }
  return { run, undo };
}

// Building and copying the large document takes seconds on a busy machine.
describe('timing on a 5,000-node document', { timeout: 60_000 }, () => {
  for (const [name, command, args, bound] of [
    ['relabel one node', C.relabel, { id: 'n2500', label: 'x' }, 50],
    ['move one node', C.moveBy, { ids: ['n2500'], by: { x: 5, y: 5 } }, 50],
    ['delete one node', C.deleteElements, { ids: ['n2500'] }, 50],
    [
      'style one node',
      C.styleSelection,
      { ids: ['n9'], style: { color: 'rose' } },
      50,
    ],
    ['duplicate a group', C.duplicate, { ids: ['g7'] }, 100],
    ['move every node', C.moveBy, { ids: ALL, by: { x: 1, y: 1 } }, 800],
  ] as [string, Command<unknown>, unknown, number][])
    it(name, () => {
      const t = timed(command, args);
      expect(t.run).toBeLessThan(bound);
      expect(t.undo).toBeLessThan(bound);
    });
});
