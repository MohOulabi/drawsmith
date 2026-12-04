'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  type EditorExtension,
  EditorRoot,
  makeRoom,
} from '@drawsmith/react/edit';

// One array for the editor's life, as with every extension.
const EXTENSIONS: readonly EditorExtension[] = [makeRoom];

// A column of steps placed by hand, and a note beside it.
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'order', label: 'Take the order', x: 0, y: 0, w: 200 },
    { id: 'pack', label: 'Pack it', x: 0, y: 110, w: 200 },
    { id: 'ship', label: 'Ship it', x: 0, y: 220, w: 200 },
    {
      id: 'note',
      label: 'Stays where it is',
      x: 280,
      y: 110,
      w: 180,
      style: { color: 'amber' },
    },
  ],
  edges: [
    { id: 'order-pack', from: 'order', to: 'pack' },
    { id: 'pack-ship', from: 'pack', to: 'ship' },
  ],
};

// Double click the first step and add a few lines with Shift and Enter.
// When you press Enter, the steps below move down to keep their gap. The
// note beside them stays.
export function MakeRoom() {
  return (
    <EditorRoot defaultDoc={DOC} extensions={EXTENSIONS}>
      <Canvas style={{ height: 380 }} pressToPan />
    </EditorRoot>
  );
}
