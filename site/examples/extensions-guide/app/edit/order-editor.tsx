'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { addOnAltClick } from './add-on-alt-click';

// [!mark list:1] [!note A list made once. A new array on every render would be checked again each time.]
const EXTENSIONS = [addOnAltClick];

export function OrderEditor() {
  return (
    // [!mark editor:7]
    <EditorRoot defaultDoc={orderFlow} extensions={EXTENSIONS}>
      <Canvas
        style={{ height: 420 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
