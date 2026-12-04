'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { bindings } from './keys';
import { Toolbar } from './toolbar';

export function OrderEditor() {
  return (
    // [!mark editor:8]
    <EditorRoot defaultDoc={orderFlow} bindings={bindings}>
      <Toolbar />
      <Canvas
        style={{ height: 420 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </EditorRoot>
  );
}
