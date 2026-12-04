'use client';

import {
  Canvas,
  EditorRoot,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { Problems } from './problems';

function Toolbar() {
  const place = usePlace();
  const { undo, canUndo } = useHistory();
  return (
    <div className='mb-2 flex gap-2'>
      <button
        type='button'
        onClick={() => place.add({ label: '' }, { field: true })}
      >
        Add
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
    </div>
  );
}

export function OrderEditor() {
  return (
    // [!mark editor:9]
    <EditorRoot defaultDoc={orderFlow}>
      <Toolbar />
      <Canvas
        style={{ height: 380 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
      <Problems />
    </EditorRoot>
  );
}
