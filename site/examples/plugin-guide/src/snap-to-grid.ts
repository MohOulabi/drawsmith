import type { DiagramDoc } from '@drawsmith/core';
import type { Op } from '@drawsmith/core/edit';
import type { EditorExtension } from '@drawsmith/react/edit';

const GRID = 20;
const snap = (v: number) => Math.round(v / GRID) * GRID;

/** The moves that put every placed stage back on the grid. */
function snapped(doc: DiagramDoc): Op[] {
  const ops: Op[] = [];
  for (const n of doc.nodes) {
    if (n.x === undefined || n.y === undefined) continue;
    if (n.x === snap(n.x) && n.y === snap(n.y)) continue;
    ops.push({ op: 'update', id: n.id, set: { x: snap(n.x), y: snap(n.y) } });
  }
  return ops;
}

// [!mark amend:26] [!note Puts every stage a person moved back on a grid of 20, in the same undo step.]
export const snapToGrid: EditorExtension = (_element, store) => {
  let off = false;
  function amend(): void {
    const { doc, version } = store.getState();
    const ops = snapped(doc);
    if (ops.length === 0) return;
    queueMicrotask(() => {
      if (off) return;
      // [!note merge joins the person's own step. ifVersion drops the amend if something else changed first.]
      store.apply(ops, { merge: true, ifVersion: version });
    });
  }
  // [!note A key, a paste or a command: a person's change that is finished as it lands.]
  const stopOps = store.onOps(event => {
    if (!event.transient && event.source === 'user') amend();
  });
  // [!note A drag is finished when the store's gesture closes, with no change of its own.]
  let dragging = store.getState().gesture;
  const stopDrag = store.subscribe(() => {
    const now = store.getState().gesture;
    if (dragging && !now) amend();
    dragging = now;
  });
  return () => {
    off = true;
    stopOps();
    stopDrag();
  };
};
