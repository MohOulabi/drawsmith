'use client';

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import orderFlow from './order-flow.json';
import { SHAPES } from './shapes'; // [!mark import]

export function OrderFlow() {
  const [picked, setPicked] = useState('Click a stage.');
  return (
    <div>
      <Diagram
        doc={orderFlow}
        title='Order flow'
        colors='system'
        shapes={SHAPES} // [!mark diagram] [!note Added to the built-in shapes, for this diagram alone.]
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
      />
      <p className='mt-2'>{picked}</p>
    </div>
  );
}
