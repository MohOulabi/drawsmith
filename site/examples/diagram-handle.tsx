'use client';

import { Diagram, type DiagramHandle } from '@drawsmith/react';
import { useRef } from 'react';

const source = `flowchart LR
  idea[Idea] --> plan[Plan] --> build[Build]
  build --> test{Tests pass?}
  test -->|No| build
  test -->|Yes| ship([Ship])`;

export function DiagramButtons() {
  // The handle: what a host can do to the view from its own controls.
  const view = useRef<DiagramHandle>(null);
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button type='button' onClick={() => view.current?.zoomIn()}>
          Zoom in
        </button>
        <button type='button' onClick={() => view.current?.zoomOut()}>
          Zoom out
        </button>
        <button type='button' onClick={() => view.current?.fit()}>
          Fit
        </button>
        <button type='button' onClick={() => view.current?.focusNode('test')}>
          Focus the check
        </button>
      </div>
      <Diagram
        ref={view}
        source={source}
        title='From idea to ship'
        style={{ height: 300 }}
      />
    </div>
  );
}
