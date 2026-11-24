'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { NodeSizer } from '@drawsmith/core/svg';
import { Diagram, type RenderNode } from '@drawsmith/react';
import { useState } from 'react';
import './content.css';

const steps: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'draft', label: 'Draft' },
    { id: 'review', label: 'Review', meta: { votes: 0 } },
    { id: 'publish', label: 'Publish' },
  ],
  edges: [
    { id: 'a', from: 'draft', to: 'review' },
    { id: 'b', from: 'review', to: 'publish' },
  ],
};

// A component inside a node may hold state and use hooks: renderNode only
// returns it. The button is marked data-drawsmith-own-input, so its clicks
// and keys are its own and never pan the view or select the node.
function Votes({ label }: { label: string }) {
  const [votes, setVotes] = useState(0);
  return (
    <div className='card'>
      <b>{label}</b>
      <button
        type='button'
        data-drawsmith-own-input=''
        className='vote'
        onClick={() => setVotes(n => n + 1)}
      >
        Approve ({votes})
      </button>
    </div>
  );
}

const renderNode: RenderNode = node =>
  node.meta?.votes === undefined ? undefined : (
    <Votes label={node.label ?? ''} />
  );

const nodeSize: NodeSizer = node =>
  node.meta?.votes === undefined ? undefined : { w: 160, h: 76 };

export function ContentControl() {
  return (
    <Diagram
      doc={steps}
      renderNode={renderNode}
      nodeSize={nodeSize}
      title='A review step with a button'
    />
  );
}
