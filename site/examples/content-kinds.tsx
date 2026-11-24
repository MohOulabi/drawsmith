'use client';

import type { DiagramNode } from '@drawsmith/core';
import type { NodeSizer } from '@drawsmith/core/svg';
import { Diagram, type RenderNode } from '@drawsmith/react';
import './content.css';
import { SERVICES } from './services';

/** The host's own fields, kept under its own key in `meta`. */
function shopOf(node: DiagramNode): { kind?: string; waiting?: number } {
  const shop = node.meta?.shop;
  if (!shop || typeof shop !== 'object' || Array.isArray(shop)) return {};
  return shop as { kind?: string; waiting?: number };
}

/** The first letters of a name, for an avatar. */
function initials(label = ''): string {
  return label
    .split(' ')
    .map(word => word[0])
    .join('')
    .slice(0, 2);
}

// One renderer, choosing by what the document says about each node. A
// node it returns nothing for is drawn by the engine as usual.
const renderNode: RenderNode = node => {
  // By shape: a circle becomes an avatar. The circle is still drawn
  // under it, so lines end on its edge.
  if (node.shape === 'circle')
    return (
      <div className='avatar'>
        <b>{initials(node.label)}</b>
        <span>{String(node.meta?.role ?? '')}</span>
      </div>
    );
  // By a field of the format: services carry a stereotype.
  if (node.stereotype === 'service')
    return (
      <div className='card'>
        <b>{node.label}</b>
        <span>{String(node.meta?.owner ?? '')}</span>
        <i data-healthy={node.meta?.healthy === true}>
          {node.meta?.healthy ? 'Healthy' : 'Failing'}
        </i>
      </div>
    );
  // By the host's own data in `meta`.
  if (shopOf(node).kind === 'queue')
    return (
      <div className='queue'>
        <b>{node.label}</b>
        <span>{shopOf(node).waiting} waiting</span>
      </div>
    );
  // Everything else (the check, the store) is left as it is.
  return undefined;
};

// Each kind of content has its own size, given before layout runs. A node
// this returns nothing for is sized by its label, as usual.
const nodeSize: NodeSizer = node => {
  if (node.shape === 'circle') return { w: 76, h: 76 };
  if (node.stereotype === 'service') return { w: 190, h: 84 };
  if (shopOf(node).kind === 'queue') return { w: 150, h: 56 };
  return undefined;
};

export function ContentKinds() {
  return (
    <Diagram
      doc={SERVICES}
      renderNode={renderNode}
      nodeSize={nodeSize}
      title='Shop services, each kind drawn its own way'
    />
  );
}
