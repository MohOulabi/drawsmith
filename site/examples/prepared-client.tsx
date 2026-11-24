'use client';

import { Diagram, type PreparedDiagram } from '@drawsmith/react';
import { useState } from 'react';

// In the browser: Diagram shows the prepared drawing at once, with no
// loading state, and keeps what a client component can have, such as a
// click handler, which a Server Component cannot pass.
export function PreparedView({
  source,
  prepared,
}: {
  source: string;
  prepared: PreparedDiagram;
}) {
  const [picked, setPicked] = useState<string>();
  return (
    <div>
      <Diagram
        source={source}
        prepared={prepared}
        title='Prepared on the server'
        onNodeClick={(_id, node) => setPicked(node.label)}
      />
      <p className='example-note'>
        {picked ? `You clicked “${picked}”.` : 'Click a step.'}
      </p>
    </div>
  );
}
