import { describe, expect, it } from 'vitest';

import * as C from '../commands';
import type { Command } from '../commands/types';
import { createDiagramStore } from './store';
import { largeDoc } from './test-large';

/* One command on a 5,000-node document, through the store (context, ops,
   history, events, selection), then its undo. On a recent laptop a command
   on one element takes a few milliseconds, most of it indexing the new
   document's ids, and moving every node about 25 ms. The bounds are several
   times that: they catch a change in kind, not noise. */

const clock = (globalThis as unknown as { performance: { now(): number } })
  .performance;

const DOC = largeDoc(5_000);
const ALL = DOC.nodes.map(n => n.id);

function timed<A>(command: Command<A>, args: A): { run: number; undo: number } {
  const runs: number[] = [];
  const undos: number[] = [];
  for (let i = 0; i < 5; i++) {
    const store = createDiagramStore({ doc: DOC });
    store.onOps(() => {});
    const t0 = clock.now();
    expect(store.run(command, args)).toMatchObject({ changed: true });
    const t1 = clock.now();
    expect(store.undo()).toBe(true);
    const t2 = clock.now();
    runs.push(t1 - t0);
    undos.push(t2 - t1);
  }
  const median = (xs: number[]) => xs.sort((a, b) => a - b)[2] as number;
  return { run: median(runs), undo: median(undos) };
}

describe('timing on a 5,000-node document', () => {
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
