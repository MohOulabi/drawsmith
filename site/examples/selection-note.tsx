'use client';

import {
  Canvas,
  EditorRoot,
  useAnchor,
  useSelection,
} from '@drawsmith/react/edit';
import doc from './checkout.drawsmith.json';

function SelectionNote() {
  const { ids } = useSelection();
  const anchor = useAnchor({
    by: 'selection',
    side: 'top',
    gap: 32,
    hideWhileEditing: true,
  });
  return (
    <div ref={anchor.ref} className='selection-note'>
      {ids.length} selected
    </div>
  );
}

// The note sits in the same box as the canvas, which it is placed in.
// Select a step, drag it, pan and zoom: the note stays above it.
export function SelectionNoteExample() {
  return (
    <EditorRoot defaultDoc={doc}>
      <div style={{ position: 'relative' }}>
        <Canvas style={{ height: 320 }} pressToPan />
        <SelectionNote />
      </div>
    </EditorRoot>
  );
}
