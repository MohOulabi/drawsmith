'use client';

import type { Rect } from '@drawsmith/core';
import type { CanConnect, OnMove, OnResize } from '@drawsmith/core/edit';
import { Canvas, EditorRoot, useAbilities } from '@drawsmith/react/edit';
import orderFlow from './order-flow.json';
import type { Role } from './session';

// [!mark rule:7] [!note Kept outside the component, so it is the same function on every render.]
const canConnect: CanConnect = ({ from, to }) => {
  if (to.id === 'cart')
    return { allowed: false, reason: 'The cart is where an order starts' };
  if (from.id === 'done')
    return { allowed: false, reason: 'A placed order leads nowhere' };
  return true;
};

// [!mark moves:9] [!note Asked on every drag frame and arrow key, after the editor's own snapping.]
const onMove: OnMove = ({ ids, from, to, doc }) => {
  // The two ends of the flow slide along their row.
  if (ids.includes('cart') || ids.includes('done'))
    return { x: to.x, y: from.y };
  // Nothing else goes left of the cart, where an order starts.
  const cart = doc.nodes.find(n => n.id === 'cart');
  if (cart?.x !== undefined && to.x < cart.x) return false;
  return to;
};

// [!mark sizes:14] [!note Asked on every frame of a handle drag, every key that sizes, and the inspector's width and height.]
const onResize: OnResize = ({ ids, from, to }) => {
  const kept: Record<string, Rect> = {};
  for (const id of ids) {
    const was = from[id];
    const box = to[id];
    if (!was || !box) continue;
    // Every stage 120 to 240 wide, in whole steps of 20, and at most 120 tall.
    const w = Math.min(240, Math.max(120, Math.round(box.w / 20) * 20));
    // Sized from the left, the right edge stays where the editor held it.
    const x = box.x === was.x ? box.x : box.x + box.w - w;
    kept[id] = { ...box, x, w, h: Math.min(120, box.h) };
  }
  return kept;
};

// [!mark notice:10]
function Notice() {
  const { readOnly, delete: canDelete } = useAbilities();
  return (
    <p role='status' style={{ marginBottom: 8 }}>
      {readOnly
        ? 'You can look at this diagram. Ask for edit rights to change it.'
        : `You can edit this diagram.${canDelete ? '' : ' Deleting is off.'}`}
    </p>
  );
}

export function FlowEditor({ role }: { role: Role }) {
  return (
    // [!mark editor:14]
    <EditorRoot
      defaultDoc={orderFlow}
      readOnly={role === 'viewer'} // [!note Every change off, while selecting, panning, zooming and copying still work.]
      abilities={{ delete: false }}
      canConnect={canConnect}
      onMove={onMove}
      onResize={onResize}
    >
      <Notice />
      <Canvas
        style={{ height: 420 }}
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
