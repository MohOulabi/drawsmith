'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useState } from 'react';
import first from './checkout.drawsmith.json';

// The page keeps the document: each change comes back through onChange,
// and passing it back changes nothing. Any other document is loaded.
export function KeptDocument({ save }: { save: (doc: DiagramDoc) => void }) {
  const [doc, setDoc] = useState<DiagramDoc>(first as DiagramDoc);
  return (
    <EditorRoot
      doc={doc}
      onChange={next => {
        setDoc(next);
        save(next);
      }}
    >
      <Canvas style={{ height: 320 }} pressToPan />
    </EditorRoot>
  );
}
