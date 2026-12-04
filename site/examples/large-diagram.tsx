'use client';

import { Diagram, type DiagramHandle, type Viewport } from '@drawsmith/react';
import { useMemo, useRef, useState } from 'react';
import { largeDoc } from './large-doc';

/** What the view draws at its zoom, read from the attribute the viewer
 *  sets on its svg: absent near, 1 with text hidden, 2 merged. */
const LEVELS: Record<string, string> = {
  '': 'Everything, with text',
  '1': 'Shapes and lines, text hidden',
  '2': 'Merged into a few paths',
};

export function LargeDiagram() {
  // Made once: 2,000 nodes in 20 frames, every node placed.
  const doc = useMemo(() => largeDoc(), []);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<DiagramHandle>(null);
  const [seen, setSeen] = useState({ zoom: 1, level: '', drawn: 0 });

  // Called at most once a frame while the view moves. It reads how much
  // of the diagram is in the page right now.
  const onViewportChange = (view: Viewport) => {
    const svg = box.current?.querySelector('svg');
    setSeen({
      zoom: view.zoom,
      level: svg?.getAttribute('data-drawsmith-far') ?? '',
      drawn: svg?.querySelectorAll('[data-drawsmith-kind="node"]').length ?? 0,
    });
  };

  return (
    <div ref={box}>
      {/* Three zooms, one for each level, for a reader with no wheel. */}
      <div className='mb-2 flex flex-wrap gap-2'>
        <button type='button' onClick={() => view.current?.zoomTo(1)}>
          Near, 100%
        </button>
        <button type='button' onClick={() => view.current?.zoomTo(0.15)}>
          Text hidden, 15%
        </button>
        <button type='button' onClick={() => view.current?.fit()}>
          The whole, merged
        </button>
      </div>
      <p className='example-note'>
        Zoom {Math.round(seen.zoom * 100)}%, drawing{' '}
        {(LEVELS[seen.level] ?? seen.level).toLowerCase()}, with{' '}
        {seen.drawn.toLocaleString()} of {doc.nodes.length.toLocaleString()}{' '}
        nodes in the page as elements of their own
      </p>
      <Diagram
        ref={view}
        doc={doc}
        title='Two thousand services'
        onViewportChange={onViewportChange}
        style={{ height: 460 }}
      />
    </div>
  );
}
