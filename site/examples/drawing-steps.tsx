'use client';

import { Diagram, useDiagramScene } from '@drawsmith/react';
import { useState } from 'react';

const first = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay --> done([Order placed])`;

// The text is read into a document. The document is laid out and drawn.
export function DrawingSteps() {
  const [source, setSource] = useState(first);
  const state = useDiagramScene({ source });
  return (
    <div>
      <label
        className='mt-4 mb-2 text-sm font-semibold'
        htmlFor='drawing-steps-text'
      >
        1. The text you write
      </label>
      <textarea
        id='drawing-steps-text'
        rows={4}
        value={source}
        onChange={event => setSource(event.target.value)}
        style={{ width: '100%', fontFamily: 'monospace' }}
      />
      <p className='mt-4 mb-2 text-sm font-semibold'>
        2. The document it is read into
      </p>
      <pre>
        {state.status === 'ok'
          ? JSON.stringify(state.doc, null, 2)
          : `Not drawn yet: ${state.status}`}
      </pre>
      <p className='mt-4 mb-2 text-sm font-semibold'>
        3. The picture drawn from the document
      </p>
      <Diagram source={source} title='Order flow' colors='page' />
    </div>
  );
}
