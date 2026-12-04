'use client';

import {
  Canvas,
  EditorRoot,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { LayoutButtons } from './layout-buttons'; // [!mark import] [!code ++]

function Toolbar() {
  const place = usePlace();
  const { undo, redo, canUndo, canRedo } = useHistory();
  return (
    <div className='mb-2 flex gap-2'>
      <button type='button' onClick={() => place.add({ label: 'New stage' })}>
        Add
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
    </div>
  );
}

export function OrderEditor() {
  return (
    <EditorRoot defaultDoc={orderFlow}>
      <Toolbar />
      {/* [!mark buttons] [!code ++] [!note Inside EditorRoot, as every part that reads the editor must be.] */}
      <LayoutButtons />
      <Canvas
        style={{ height: 480 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
