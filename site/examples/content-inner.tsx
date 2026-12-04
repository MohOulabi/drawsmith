'use client';

import type { DiagramDoc } from '@drawsmith/core';
import type { NodeSizer } from '@drawsmith/core/svg';
import { Diagram, type RenderNode } from '@drawsmith/react';
import { useState } from 'react';
import './content.css';

const shapes: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'check', label: 'Paid?', shape: 'diamond' },
    { id: 'start', label: 'Order', shape: 'ellipse' },
    { id: 'store', label: 'Orders', shape: 'cylinder' },
  ],
  edges: [],
};

// `state.inner` is the area inside the shape, as a box within the node's
// box. Placed there, the card stays inside the outline on every shape.
const inside: RenderNode = (node, { inner }) => (
  <div
    className='inner-card'
    style={{
      marginLeft: inner.x,
      marginTop: inner.y,
      width: inner.width,
      height: inner.height,
    }}
  >
    <strong>{node.label}</strong>
    <span>{node.shape}</span>
  </div>
);

// The same card filling the node's whole box, for comparison: its
// corners run over the outline.
const wholeBox: RenderNode = node => (
  <div className='inner-card'>
    <strong>{node.label}</strong>
    <span>{node.shape}</span>
  </div>
);

const nodeSize: NodeSizer = () => ({ w: 160, h: 96 });

export function ContentInner() {
  const [fill, setFill] = useState<'inner' | 'box'>('inner');
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button type='button' onClick={() => setFill('inner')}>
          Inside the shape
        </button>
        <button type='button' onClick={() => setFill('box')}>
          The whole box
        </button>
      </div>
      {/* A renderer is asked again only when its node or state changes,
          so the other way of placing the card draws a fresh view. */}
      <Diagram
        key={fill}
        doc={shapes}
        renderNode={fill === 'inner' ? inside : wholeBox}
        nodeSize={nodeSize}
        title='Cards placed inside a diamond, an ellipse and a cylinder'
      />
    </div>
  );
}
