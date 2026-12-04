'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from '../order-flow.json';
import { SelectionMenu } from './selection-menu';

export function OrderEditor() {
  return (
    // [!mark editor:8] [!note The menu sits inside EditorRoot, so its hooks reach the editor.]
    <EditorRoot defaultDoc={orderFlow}>
      <Canvas
        style={{ height: 420 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
      <SelectionMenu />
    </EditorRoot>
  );
}
