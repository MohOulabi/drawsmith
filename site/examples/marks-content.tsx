'use client';

import type { NodeSizer } from '@drawsmith/core/svg';
import { createMarks, Diagram, type RenderNode } from '@drawsmith/react';
import { useMemo } from 'react';
import './content.css';

const source = `flowchart LR
  fetch[Fetch orders] --> sum[Add them up] --> send[Send the report]`;

// A card that shows the node's mark as a status chip. When only the mark
// changes, only this node's content is drawn again.
const renderNode: RenderNode = (node, state) => (
  <div className='card'>
    <b>{node.label}</b>
    <span>{state.mark ?? 'waiting'}</span>
  </div>
);

const nodeSize: NodeSizer = () => ({ w: 150, h: 56 });

export function MarksContent() {
  const marks = useMemo(() => createMarks(), []);
  const steps = ['fetch', 'sum', 'send'];
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button
          type='button'
          onClick={() => {
            const next = steps.find(id => marks.get(id) !== 'done');
            if (next) marks.update({ [next]: 'done' });
          }}
        >
          Finish the next step
        </button>
        <button type='button' onClick={() => marks.set({})}>
          Start again
        </button>
      </div>
      <Diagram
        source={source}
        marks={marks}
        renderNode={renderNode}
        nodeSize={nodeSize}
        title='A report, step by step'
      />
    </div>
  );
}
