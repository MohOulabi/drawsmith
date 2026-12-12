'use client'; // [!mark client] [!note Next.js and other server component setups need this line. Vite ignores it.]

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import orderFlow from './order-flow.json'; // [!mark import]

export function OrderFlow() {
  const [picked, setPicked] = useState('Click a stage.');
  return (
    <div>
      <Diagram
        doc={orderFlow} // [!mark doc]
        title='Order flow'
        colors='system'
        // [!mark click] [!note Called with the node's id and the node as the document holds it.]
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
      />
      <p style={{ marginTop: 8 }}>{picked}</p>
    </div>
  );
}
