'use client';

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';

const source = `flowchart LR
  cart[Cart] --> pay[Payment]
  pay --> done([Confirmation])
  pay -->|declined| cart`;

export function DiagramClicks() {
  const [said, setSaid] = useState('Click a step or a line.');
  return (
    <div>
      <Diagram
        source={source}
        title='Checkout'
        style={{ height: 200 }}
        // [!code highlight] [!note It gets the node's id and the node as the document holds it. Enter or Space on a node reached with the keyboard calls it too.]
        onNodeClick={(id, node) => setSaid(`Step ${id}: ${node.label}`)}
        // [!code highlight:3] [!note A line's click gets its id and the line, with the ids of the two steps it joins.]
        onEdgeClick={(id, edge) =>
          setSaid(`Line ${id}, from ${edge.from} to ${edge.to}`)
        }
      />
      <p className='example-note'>{said}</p>
    </div>
  );
}
