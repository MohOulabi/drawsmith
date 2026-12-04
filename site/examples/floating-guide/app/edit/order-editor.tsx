'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { SelectionBar } from './selection-bar';

export function OrderEditor() {
  return (
    <EditorRoot defaultDoc={orderFlow}>
      {/* [!mark box:8] [!note The bar is placed from the corner of this box, so the box holds both.] */}
      <div style={{ position: 'relative' }}>
        <Canvas
          style={{ height: 420 }}
          colors='system'
          pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
        />
        <SelectionBar />
      </div>
    </EditorRoot>
  );
}
