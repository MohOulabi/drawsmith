'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram, type DiagramHandle, type Viewport } from '@drawsmith/react';
import { useRef, useState } from 'react';

const LEVELS: Record<string, string> = {
  '': 'every node, with its text',
  '1': 'shapes and lines, text hidden',
  '2': 'a few merged paths',
};

export function ServiceMap({ doc }: { doc: DiagramDoc }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<DiagramHandle>(null);
  const [seen, setSeen] = useState({ zoom: 1, level: '', inPage: 0 });

  // [!mark watch:8] [!note Called at most once a frame while the view moves.]
  function onViewportChange(viewport: Viewport) {
    const svg = box.current?.querySelector('svg');
    setSeen({
      zoom: viewport.zoom,
      level: svg?.getAttribute('data-drawsmith-far') ?? '',
      inPage: svg?.querySelectorAll('[data-drawsmith-kind="node"]').length ?? 0,
    });
  }

  return (
    <div ref={box}>
      {/* [!mark buttons:11] */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type='button' onClick={() => view.current?.zoomTo(1)}>
          Near
        </button>
        <button type='button' onClick={() => view.current?.zoomTo(0.15)}>
          Further out
        </button>
        <button type='button' onClick={() => view.current?.fit()}>
          The whole map
        </button>
      </div>
      <p>
        Zoom {Math.round(seen.zoom * 100)}%, drawing{' '}
        {LEVELS[seen.level] ?? seen.level}, with {seen.inPage.toLocaleString()}{' '}
        of {doc.nodes.length.toLocaleString()} nodes in the page
      </p>
      <Diagram
        ref={view}
        doc={doc} // [!mark diagram:5] [!note The same component as for a small diagram. Nothing here is about size.]
        title='Two thousand services'
        onViewportChange={onViewportChange}
        style={{ height: 460 }}
      />
    </div>
  );
}
