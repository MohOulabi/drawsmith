'use client';

import type { CanConnect } from '@drawsmith/core/edit';
import { Canvas, EditorRoot, useAbilities } from '@drawsmith/react/edit';
import type { Role } from '../../lib/session';
import orderFlow from '../order-flow.json';

// [!mark rule:7] [!note Kept outside the component, so it is the same function on every render.]
const canConnect: CanConnect = ({ from, to }) => {
  if (to.id === 'cart')
    return { allowed: false, reason: 'The cart is where an order starts' };
  if (from.id === 'done')
    return { allowed: false, reason: 'A placed order leads nowhere' };
  return true;
};

// [!mark notice:10]
function Notice() {
  const { readOnly, delete: canDelete } = useAbilities();
  return (
    <p role='status' className='mb-2'>
      {readOnly
        ? 'You can look at this diagram. Ask for edit rights to change it.'
        : `You can edit this diagram.${canDelete ? '' : ' Deleting is off.'}`}
    </p>
  );
}

export function FlowEditor({ role }: { role: Role }) {
  return (
    // [!mark editor:12]
    <EditorRoot
      defaultDoc={orderFlow}
      readOnly={role === 'viewer'} // [!note Every change off, while selecting, panning, zooming and copying still work.]
      abilities={{ delete: false }}
      canConnect={canConnect}
    >
      <Notice />
      <Canvas
        style={{ height: 420 }}
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
