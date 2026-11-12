import { describe, expect, it } from 'vitest';

import * as C from '../commands';
import { applyOps } from '../ops/apply';
import { createDiagramStore, historyOf } from './store';
import { largeDoc, retainedBytes } from './test-large';

/* What 100 undo steps keep alive on a 2,000-node document, beyond the
   document itself, measured with the model in `retainedBytes`. The bar is
   5 MB. */

const MB = 1024 * 1024;
const DOC = largeDoc(2_000);

// Building and editing 2,000 nodes a hundred times takes seconds when the
// suite shares a busy machine; the limit under test is memory, not time.
describe('memory for 100 undo steps on 2,000 nodes', {
  timeout: 60_000,
}, () => {
  it('is far under 5 MB for typical edits', () => {
    const store = createDiagramStore({ doc: DOC });
    for (let i = 0; i < 100; i++) {
      const id = `n${(i * 37) % 2_000}`;
      const actions = [
        () => store.run(C.relabel, { id, label: `Edited ${i}` }),
        () => store.run(C.moveBy, { ids: [id], by: { x: 10, y: 5 } }),
        () =>
          store.run(C.styleSelection, { ids: [id], style: { fill: 'sky' } }),
        () =>
          store.run(C.addNode, {
            node: { label: 'New' },
            at: { x: i, y: -100 },
          }),
        () => store.run(C.connect, { from: id, to: 'n1' }),
        () => store.run(C.deleteElements, { ids: [id] }),
        () => store.run(C.resize, { id, box: { x: 0, y: 0, w: 200, h: 90 } }),
        () => store.run(C.group, { ids: [id, `n${i + 1}`] }),
        () => store.run(C.moveBy, { ids: ['g3'], by: { x: 3, y: 3 } }),
        () => {
          const g = store.gesture();
          for (let f = 0; f < 60; f++)
            g.run(C.moveBy, { ids: [id], by: { x: 1.25, y: 0.5 } });
          g.commit();
        },
      ];
      (actions[i % actions.length] as () => void)();
    }
    const bytes = retainedBytes(historyOf(store), store.getState().doc);
    expect(bytes).toBeLessThan(0.5 * MB);
    while (store.undo());
    const redo = retainedBytes(historyOf(store), store.getState().doc);
    expect(redo).toBeLessThan(0.5 * MB);
  });

  it('is under 5 MB when every step moves every node', () => {
    const store = createDiagramStore({ doc: DOC });
    const ids = DOC.nodes.map(n => n.id);
    for (let i = 0; i < 100; i++)
      store.run(C.moveBy, { ids, by: { x: 1.5, y: -0.25 } });
    expect(store.getState().doc.nodes[1]?.x).toBe(310);
    const bytes = retainedBytes(historyOf(store), store.getState().doc);
    expect(bytes).toBeLessThan(5 * MB);
    while (store.undo());
    expect(store.getState().doc).toEqual(DOC);
    const redo = retainedBytes(historyOf(store), store.getState().doc);
    expect(redo).toBeLessThan(5 * MB);
  });

  it('would be several times that if steps kept whole old elements', () => {
    const r = applyOps(DOC, [
      { op: 'move', ids: DOC.nodes.map(n => n.id), by: { x: 1.5, y: -0.25 } },
    ]);
    if (!r.ok) throw new Error('refused');
    const unpacked = 100 * retainedBytes(r.inverse, r.doc);
    expect(unpacked).toBeGreaterThan(15 * MB);
  });
});
