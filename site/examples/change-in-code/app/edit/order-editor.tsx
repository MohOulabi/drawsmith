'use client';

import { coerceDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useState } from 'react';
import orderFlow from '../order-flow.json';
import { CodeButtons } from './code-buttons';

export function OrderEditor() {
  // [!mark store:3] [!note Made once, on the first render. The page and the editor share it.]
  const [store] = useState(() =>
    createDiagramStore({ doc: coerceDoc(orderFlow).doc })
  );
  return (
    <>
      <CodeButtons store={store} />
      {/* [!mark editor:7] */}
      <EditorRoot store={store}>
        <Canvas
          style={{ height: 420 }}
          colors='system'
          pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas. A full-page editor drops it.]
        />
      </EditorRoot>
    </>
  );
}
