'use client';

import { describeDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { useDoc, useImportDoc, useViewport } from '@drawsmith/react/edit';
import { useState } from 'react';

// [!mark texts:13]
const IDEAS = `mindmap
  Launch ideas
    Press kit
    Live demo
      Short video
    Blog post`;

const PAYING = `sequenceDiagram
  participant Shop
  participant Bank
  Shop->>Bank: Charge the card
  Bank-->>Shop: Paid
  Shop->>Shop: Mark the order paid`;

export function RegionButtons() {
  const { doc } = useDoc();
  const place = useImportDoc();
  const viewport = useViewport();
  const [said, setSaid] = useState('');

  // [!mark add:8]
  async function add(text: string, what: string) {
    const read = fromMermaid(text);
    if (read.status !== 'ok') return;
    // [!note The diagram arrives as a region beside what is there, as one undo step.]
    const result = await place.beside(read.doc, {
      step: { label: `Add ${what}` },
    });
    setSaid(result.status === 'ok' ? `Added ${what}.` : result.message);
  }

  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      <button type='button' onClick={() => add(IDEAS, 'a mind map')}>
        Add a mind map
      </button>
      <button type='button' onClick={() => add(PAYING, 'a sequence diagram')}>
        Add a sequence diagram
      </button>
      {/* [!mark fit:3] [!note The region lands beside the diagram, which may be out of view.] */}
      <button type='button' onClick={() => viewport.fit()}>
        Show all
      </button>
      {/* [!mark summary] [!note Counts the regions beside the canvas's own shapes.] */}
      <span aria-live='polite'>
        {said} {describeDoc(doc).summary}
      </span>
    </div>
  );
}
