import type { DiagramDoc } from '@drawsmith/core';
import {
  applyOps,
  createDiagramStore,
  duplicate,
  setLocked,
} from '@drawsmith/core/edit';

// Changing a document from code, with no editor: a store holds it, runs
// commands by the rules a person would meet, and keeps the history.
export function changeFromCode(doc: DiagramDoc) {
  const store = createDiagramStore({ doc, abilities: { delete: false } });

  // Told every change, as the editor is.
  const stop = store.onOps(event => console.log(event.ops.length, 'ops'));

  // A command acts on the selection, as one undo step.
  store.select(['cart']);
  store.run(duplicate, {});
  store.run(setLocked, { locked: true });

  // Undo and redo, by step.
  store.undo();
  const steps = store.getState().history.undo.map(step => step.name);

  // A program's own edit goes round the rules a person meets.
  const placed = applyOps(store.getState().doc, [
    { op: 'update', id: 'cart', set: { label: 'Basket' } },
  ]);

  stop();
  return { doc: store.getState().doc, steps, placed };
}
