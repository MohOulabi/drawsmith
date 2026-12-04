'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useState } from 'react';

const source = `kanban
  todo[To do]
    docs[Write the docs]@{ priority: 'High' }
    tests[Cover the importer]
  doing[In progress]
    fix[Fix the label overlap]@{ ticket: DS-12, assigned: 'Layla' }
  done[Done]`;

const read = fromMermaid(source);
const board: DiagramDoc | undefined =
  read.status === 'ok' ? read.doc : undefined;

// The board as an editor holds it: drag a card within its column or into
// another one, and the Mermaid under it follows in the new order.
export function KanbanBoard() {
  const [doc, setDoc] = useState(board);
  if (!doc) return <p>Not read: {read.status}</p>;
  return (
    <div>
      <EditorRoot doc={doc} onChange={(next: DiagramDoc) => setDoc(next)}>
        <Canvas style={{ height: 320 }} pressToPan />
      </EditorRoot>
      <p className='example-note'>Written back as Mermaid:</p>
      <pre className='example-note'>{toMermaid(doc).text}</pre>
    </div>
  );
}
