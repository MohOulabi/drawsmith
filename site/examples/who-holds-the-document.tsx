'use client';

import { coerceDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';
import { useState } from 'react';
import checkout from './checkout.drawsmith.json';

function Buttons() {
  const place = usePlace();
  const { undo, canUndo } = useHistory();
  return (
    <div className='mb-2 flex flex-wrap gap-2'>
      <button type='button' onClick={() => place.add({ label: 'New step' })}>
        Add
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
    </div>
  );
}

// The page holds the document. Every change comes back through onChange,
// and passing it back as doc makes no new step.
export function WhoHoldsTheDocument() {
  // [!note Repaired once, when the page first renders, so the page always holds a valid document.]
  const [doc, setDoc] = useState(() => coerceDoc(checkout).doc);
  return (
    <div>
      {/* [!note The page keeps each change and passes it back. That makes no second undo step.] */}
      <EditorRoot doc={doc} onChange={next => setDoc(next)}>
        <Buttons />
        <Canvas style={{ height: 320 }} pressToPan />
      </EditorRoot>
      <p className='self-center text-sm tabular-nums'>
        The page holds {doc.nodes.length} nodes and {doc.edges.length} lines.
      </p>
    </div>
  );
}
