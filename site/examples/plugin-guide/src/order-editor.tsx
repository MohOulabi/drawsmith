'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from './order-flow.json';
import { snapToGrid } from './snap-to-grid';
import { starButton } from './star-button';

// [!mark list:1] [!note Attached in this order, and taken off last first.]
const EXTENSIONS = [snapToGrid, starButton];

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
