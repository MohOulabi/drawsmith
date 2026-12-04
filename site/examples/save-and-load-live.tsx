'use client';

import { coerceDoc } from '@drawsmith/core';
import { useState } from 'react';
import { DiagramEditor } from './save-and-load/app/diagrams/[id]/diagram-editor';
import doc from './save-and-load/lib/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/* The page has no server, so a save to `/api/diagrams/...` is answered
   here: with 204, or with 500 while the box below is ticked. */
const failing = { on: false };
if (typeof window !== 'undefined' && !('drawsmithAnswersDiagrams' in window)) {
  Object.assign(window, { drawsmithAnswersDiagrams: true });
  const send = window.fetch.bind(window);
  window.fetch = (input, init) =>
    String(input).startsWith('/api/diagrams/') && init?.method === 'PUT'
      ? new Promise(done =>
          setTimeout(
            () => done(new Response(null, { status: failing.on ? 500 : 204 })),
            300
          )
        )
      : send(input, init);
}

/** The save and load guide's editor, with its saves answered in the page
 *  and a box that makes them fail. */
export function SaveAndLoadLive() {
  const [fail, setFail] = useState(false);
  return (
    <>
      <label className='example-check'>
        <input
          type='checkbox'
          checked={fail}
          onChange={event => {
            failing.on = event.target.checked;
            setFail(event.target.checked);
          }}
        />{' '}
        Make saves fail on this page
      </label>
      <DiagramEditor id='order-flow' initialDoc={initialDoc} />
    </>
  );
}
