'use client';

import { SceneSvg, useDiagramScene } from '@drawsmith/react';
import { type MouseEvent, useState } from 'react';

const source = `flowchart LR
  order[Order placed] --> pay{Paid?}
  pay -->|Yes| ship[Ship it]
  pay -->|No| remind[Send a reminder]`;

// A view of your own: the hook runs the whole chain (reading the Mermaid,
// measuring, laying out) and gives plain state. You decide what each state
// looks like, and draw the scene with SceneSvg where you want it.
export function OwnView() {
  const state = useDiagramScene({ source });
  const [picked, setPicked] = useState<string>();

  if (state.status === 'loading') return <p>Drawing…</p>;
  if (state.status !== 'ok') return <p>Nothing to draw: {state.status}.</p>;
  const { doc, scene } = state;

  // Every drawn item is a <g> carrying data-drawsmith-kind and
  // data-drawsmith-id, so one handler round the svg finds what was clicked.
  const onClick = (event: MouseEvent) => {
    const item = (event.target as Element).closest('[data-drawsmith-kind]');
    if (item?.getAttribute('data-drawsmith-kind') !== 'node') return;
    const id = item.getAttribute('data-drawsmith-id');
    setPicked(doc.nodes.find(node => node.id === id)?.label);
  };

  return (
    <div>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the example shows a pointer; Diagram gives the keyboard walk */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: as above */}
      <div onClick={onClick}>
        <SceneSvg
          scene={scene}
          title='Orders'
          clickable={['node']}
          style={{ maxWidth: '100%', height: 'auto' }}
        />
      </div>
      <p>{picked ? `You picked “${picked}”.` : 'Click a step.'}</p>
    </div>
  );
}
