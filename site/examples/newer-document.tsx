'use client';

import { coerceDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { useState } from 'react';

// A document written by a newer release: a field and a shape this one
// does not know.
const fromNewer = `{
  "version": 1,
  "nodes": [
    { "id": "cart", "label": "Cart", "badge": "new" },
    { "id": "pay", "label": "Pay", "shape": "hexagram" }
  ],
  "edges": [{ "id": "to-pay", "from": "cart", "to": "pay" }]
}`;

function read(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Repaired, drawn, and nothing lost: what it cannot read waits under meta.
export function NewerDocument() {
  const [text, setText] = useState(fromNewer);
  const { doc, notes } = coerceDoc(read(text));
  return (
    <div>
      <label
        className='mt-4 mb-2 text-sm font-semibold'
        htmlFor='newer-document-text'
      >
        The document as saved
      </label>
      <textarea
        id='newer-document-text'
        rows={8}
        value={text}
        onChange={event => setText(event.target.value)}
        style={{ width: '100%', fontFamily: 'monospace' }}
      />
      <Diagram doc={doc} title='A document from a newer release' />
      <p className='mt-4 mb-2 text-sm font-semibold'>What coerceDoc said</p>
      <ul className='list-disc ps-5 text-sm'>
        {notes.length ? (
          notes.map(note => (
            <li key={`${note.path} ${note.code}`}>
              <code>{note.path || 'the document'}</code>:{' '}
              <code>{note.code}</code>
            </li>
          ))
        ) : (
          <li>nothing: this release reads every field</li>
        )}
      </ul>
    </div>
  );
}
