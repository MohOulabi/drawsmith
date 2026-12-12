'use client';

import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import orderFlow from './order-flow.json';

export function OrderFlow() {
  const [picked, setPicked] = useState('اختر مرحلة.');
  return (
    <div>
      <Diagram
        doc={orderFlow}
        title='مسار الطلب' // [!mark title] [!note What a screen reader says the diagram is.]
        colors='system'
        onNodeClick={(_id, node) => setPicked(`اخترت: ${node.label}`)}
      />
      <p className='mt-2'>{picked}</p>
    </div>
  );
}
