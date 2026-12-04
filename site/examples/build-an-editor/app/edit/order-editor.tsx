'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { NodePanel } from './node-panel';
import { Toolbar } from './toolbar';

export function OrderEditor() {
  return (
    // [!mark editor:9] [!note Every part that uses a hook sits inside EditorRoot, above or below the canvas.]
    <EditorRoot defaultDoc={orderFlow}>
      <Toolbar />
      <Canvas
        style={{ height: 420 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
      <NodePanel />
    </EditorRoot>
  );
}
