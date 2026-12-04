'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { useState } from 'react';
import doc from './ready-made-editor/lib/order-flow.json';
import { DiagramEditor } from './rtl/app/editor/diagram-editor';
import { OrderFlow } from './rtl/app/order-flow';

const initialDoc = coerceDoc(doc).doc;

/** The Arabic page's two files that draw: the diagram, and the ready-made
 *  editor with its saves answered in the page, held under the width at
 *  which it docks its side columns. */
export function RtlLive() {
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
      {/* What the app's layout sets on its html element. */}
      <div lang='ar' dir='rtl'>
        {view === 'diagram' ? (
          <OrderFlow />
        ) : (
          <div style={{ maxWidth: 700, marginInline: 'auto' }}>
            <DiagramEditor initialDoc={initialDoc} />
          </div>
        )}
      </div>
    </div>
  );
}
