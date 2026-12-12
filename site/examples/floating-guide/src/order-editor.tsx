'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from './order-flow.json';
import { ResizeKnob } from './resize-knob';
import { SelectionBar } from './selection-bar';

export function OrderEditor() {
  return (
    <EditorRoot defaultDoc={orderFlow}>
      {/* [!mark box:9] [!note The bar and the knob are placed from the corner of this box, so the box holds them and the canvas.] */}
      <div style={{ position: 'relative' }}>
        <Canvas
          style={{ height: 420 }}
          colors='system'
          pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
        />
        <SelectionBar />
        <ResizeKnob />
      </div>
    </EditorRoot>
  );
}
