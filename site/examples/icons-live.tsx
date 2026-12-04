'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { useState } from 'react';
import { DiagramEditor } from './icons/app/editor/diagram-editor';
import { OrderFlow } from './icons/app/order-flow';
import doc from './ready-made-editor/lib/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The icons page's two files that draw: the diagram, and the ready-made
 *  editor with its saves answered in the page, held under the width at
 *  which it docks its side columns. */
export function IconsLive() {
  const [view, setView] = useState<'diagram' | 'editor'>('diagram');
  return (
    <div>
      <div className='example-controls'>
        <button
          type='button'
          aria-pressed={view === 'diagram'}
          onClick={() => setView('diagram')}
        >
          The diagram
        </button>
        <button
          type='button'
          aria-pressed={view === 'editor'}
          onClick={() => setView('editor')}
        >
          The ready-made editor
        </button>
      </div>
      {view === 'diagram' ? (
        <OrderFlow />
      ) : (
        <div style={{ maxWidth: 700, marginInline: 'auto' }}>
          <DiagramEditor initialDoc={initialDoc} />
        </div>
      )}
    </div>
  );
}
