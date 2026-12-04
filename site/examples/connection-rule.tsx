'use client';

import type { CanConnect } from '@drawsmith/core/edit';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import doc from './checkout.drawsmith.json';

// Nothing may lead back into the cart, and nothing may leave a finished
// order. A refused line is drawn refused, with the reason under it.
const canConnect: CanConnect = ({ from, to }) => {
  if (to.id === 'cart')
    return { allowed: false, reason: 'The cart is where it starts' };
  if (from.id === 'done')
    return { allowed: false, reason: 'A placed order goes nowhere' };
  return true;
};

export function ConnectionRule() {
  return (
    <EditorRoot
      defaultDoc={doc}
      canConnect={canConnect}
      abilities={{ delete: false }}
    >
      <Canvas style={{ height: 320 }} pressToPan />
    </EditorRoot>
  );
}
