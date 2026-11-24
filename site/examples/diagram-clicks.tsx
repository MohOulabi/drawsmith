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
        style={{ height: 280 }}
        // The node's id and the node as the document holds it. Enter or
        // Space on a node reached with the keyboard calls it too.
        onNodeClick={(id, node) => setSaid(`Step ${id}: ${node.label}`)}
        onEdgeClick={(id, edge) =>
          setSaid(`Line ${id}, from ${edge.from} to ${edge.to}`)
        }
      />
      <p className='example-note'>{said}</p>
    </div>
  );
}
