'use client'; // [!mark client] [!note A function prop cannot travel from your server to the browser, so this file runs in the browser.]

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
      <p className='mt-2'>{picked}</p>
    </div>
  );
}
