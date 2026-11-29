'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { describeDoc } from '@drawsmith/core';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useState } from 'react';
import launch from './side-by-side.drawsmith.json';

// A flowchart with a mind map beside it, in one document. The map is a
// region: its own layout places its topics, and the canvas round it is
// free. Hover the map to see its chip, drag the chip to move the map, or
// select a topic and press Tab to add one.
export function SideBySide() {
  const [doc, setDoc] = useState(launch as DiagramDoc);
  return (
    <div>
      <EditorRoot doc={doc} onChange={(next: DiagramDoc) => setDoc(next)}>
        <Canvas style={{ height: 420 }} />
      </EditorRoot>
      <p className='example-note'>{describeDoc(doc).summary}</p>
    </div>
  );
}
