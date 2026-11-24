'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { NodeSizer } from '@drawsmith/core/svg';
import { Diagram, type RenderNode } from '@drawsmith/react';
import './content.css';

const shapes: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'box', label: 'rect', shape: 'rect' },
    { id: 'diamond', label: 'diamond', shape: 'diamond' },
    { id: 'ellipse', label: 'ellipse', shape: 'ellipse' },
    { id: 'cylinder', label: 'cylinder', shape: 'cylinder' },
  ],
  edges: [],
};

// Content is laid out in the node's box, its rectangle, whatever the
// shape. The dashed line shows that box: on a diamond, an ellipse or a
// cylinder its corners lie outside the outline. A small label centred in
// the box stays inside every one of them.
const renderNode: RenderNode = node => (
  <div className='box-shown'>
    <span>{node.shape}</span>
  </div>
);

const nodeSize: NodeSizer = () => ({ w: 140, h: 80 });

export function ContentBox() {
  return (
    <Diagram
      doc={shapes}
      renderNode={renderNode}
      nodeSize={nodeSize}
      title='The box content is laid out in, on four shapes'
    />
  );
}
