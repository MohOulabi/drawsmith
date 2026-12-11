'use client';

import { Diagram, type DiagramHandle } from '@drawsmith/react';
import { useRef } from 'react';
import releaseFlow from './release-flow.json';

export function ReleaseFlow() {
  const view = useRef<DiagramHandle>(null); // [!mark handle]
  return (
    <div>
      <Diagram
        ref={view}
        doc={releaseFlow}
        title='From pull request to release'
        readableFit={12} // [!mark readable] [!note Labels open at 12 pixels or larger. A diagram that fits whole at that size still opens whole.]
      />
      {/* [!mark buttons:8] */}
      <div className='mt-2 flex gap-2'>
        <button type='button' onClick={() => view.current?.fit()}>
          Show it all
        </button>
        <button type='button' onClick={() => view.current?.reset()}>
          Back to the start
        </button>
      </div>
    </div>
  );
}
