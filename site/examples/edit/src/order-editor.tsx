'use client'; // [!note Next.js and other server component setups need this line. Vite ignores it.]

import {
  Canvas,
  EditorRoot,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';
import orderFlow from './order-flow.json';

// [!mark toolbar:18]
function Toolbar() {
  const place = usePlace(); // [!note A hook reads the editor above it, so this component sits inside EditorRoot.]
  const { undo, redo, canUndo, canRedo } = useHistory();
  return (
    <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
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
    // [!mark editor:8]
    <EditorRoot defaultDoc={orderFlow}>
      <Toolbar />
      <Canvas
        style={{ height: 480 }} // [!note A canvas fills its box, so the box needs a height.]
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
