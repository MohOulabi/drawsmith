'use client';

import type { NodeSizer } from '@drawsmith/core/svg';
import { Diagram, type RenderNode } from '@drawsmith/react';
import './content.css';
import { ORDER_STEPS } from './order-steps';

// The smallest renderNode: the same card for every node. It returns plain
// elements, so it is a function and not a component, and it is defined
// outside the component, so it stays the same between renders.
const renderNode: RenderNode = node => (
  <div className='card'>
    <b>{node.label}</b>
    <span>{node.id}</span>
  </div>
);

// Layout runs before anything is on the page, so it is told how large a
// card is. Nodes the document gives a `w` and `h` keep theirs.
const nodeSize: NodeSizer = () => ({ w: 150, h: 56 });

export function ContentFirst() {
  return (
    <Diagram
      doc={ORDER_STEPS}
      renderNode={renderNode}
      nodeSize={nodeSize}
      title='An order, every step a card'
    />
  );
}
