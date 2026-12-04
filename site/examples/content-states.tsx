'use client';

import type { NodeSizer } from '@drawsmith/core/svg';
import type { RenderNode } from '@drawsmith/react';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useState } from 'react';
import './content.css';
import { ORDER_STEPS } from './order-steps';

// In an editor the renderer is told whether the node is selected or under
// the pointer, and in which colours the diagram is drawn. It is called
// again only when one of those changes for that node.
const renderNode: RenderNode = (node, state) => (
  <div
    className='card'
    data-selected={state.selected}
    data-hovered={state.hovered}
  >
    <b>{node.label}</b>
    <span>
      {state.selected ? 'Selected' : state.hovered ? 'Pointed at' : node.id}
      {state.colorMode ? `, ${state.colorMode}` : ''}
    </span>
  </div>
);

const nodeSize: NodeSizer = () => ({ w: 160, h: 60 });

export function ContentStates() {
  // Absent, the canvas takes its colours from the page, and the renderer is
  // told no mode: CSS follows the page by itself.
  const [colors, setColors] = useState<'light' | 'dark'>();
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button type='button' onClick={() => setColors('light')}>
          Light
        </button>
        <button type='button' onClick={() => setColors('dark')}>
          Dark
        </button>
        <button type='button' onClick={() => setColors(undefined)}>
          The page's
        </button>
      </div>
      <EditorRoot defaultDoc={ORDER_STEPS} nodeSize={nodeSize}>
        <Canvas
          renderNode={renderNode}
          colors={colors}
          style={{ height: 320 }}
          pressToPan
        />
      </EditorRoot>
    </div>
  );
}
