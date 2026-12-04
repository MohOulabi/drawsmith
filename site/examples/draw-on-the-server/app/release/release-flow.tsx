'use client';

import { Diagram, type PreparedDiagram } from '@drawsmith/react';
import { useState } from 'react';
import { releaseFlow } from '../../lib/release-flow';

export function ReleaseFlow({ prepared }: { prepared: PreparedDiagram }) {
  const [picked, setPicked] = useState('Click a step.');
  return (
    <div>
      <Diagram
        // [!mark client:2] [!note The same text as on the server, so Diagram knows the drawing is its own.]
        source={releaseFlow}
        prepared={prepared}
        title='Releasing'
        colors='system'
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
      />
      <p className='mt-2'>{picked}</p>
    </div>
  );
}
