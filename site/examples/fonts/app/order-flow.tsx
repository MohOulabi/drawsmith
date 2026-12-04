'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import { brandFonts } from '../lib/brand-fonts'; // [!code ++]

export function OrderFlow({ doc }: { doc: DiagramDoc }) {
  const [picked, setPicked] = useState('Click a stage.');
  return (
    <div>
      <Diagram
        doc={doc}
        fontSet={brandFonts} // [!mark diagram] [!code ++]
        title='Order flow'
        colors='system'
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
      />
      <p className='mt-2'>{picked}</p>
    </div>
  );
}
