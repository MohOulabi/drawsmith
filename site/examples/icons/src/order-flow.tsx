'use client';

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import { icons } from './icons'; // [!mark import]
import orderFlow from './order-flow.json';

export function OrderFlow() {
  const [picked, setPicked] = useState('Click a stage.');
  return (
    <div>
      <Diagram
        doc={orderFlow}
        title='Order flow'
        colors='system'
        icons={icons} // [!mark diagram] [!note The set every icon name on a node is looked up in.]
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
      />
      <p className='mt-2'>{picked}</p>
    </div>
  );
}
