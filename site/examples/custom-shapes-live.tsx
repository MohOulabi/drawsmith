'use client';

import './page-answers-saves';
import { useState } from 'react';
import App from './custom-shapes/src/App';
import { OrderFlow } from './custom-shapes/src/order-flow';

/** The shapes page's two files that draw: the diagram, and the ready-made
 *  editor with its saves answered in the page, held under the width at
 *  which it docks its side columns. */
export function CustomShapesLive() {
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
          <App />
        </div>
      )}
    </div>
  );
}
