'use client';

import type { DiagramDoc } from '@drawsmith/core';
import {
  Diagram,
  type RenderEdgeLabel,
  type RenderEndLabel,
  type RenderFrameTitle,
} from '@drawsmith/react';
import './content.css';

const shop: DiagramDoc = {
  version: 1,
  direction: 'LR',
  groups: [
    { id: 'store', label: 'Store (eu-west)', meta: { region: 'eu-west' } },
  ],
  nodes: [
    { id: 'customer', label: 'Customer' },
    { id: 'order', label: 'Order', group: 'store' },
    { id: 'item', label: 'Line item', group: 'store' },
  ],
  edges: [
    {
      id: 'places',
      from: 'customer',
      to: 'order',
      label: 'places',
      fromLabel: '1',
      toLabel: '0..*',
      meta: { perDay: 340 },
    },
    {
      id: 'holds',
      from: 'order',
      to: 'item',
      label: 'holds',
      fromLabel: '1',
      toLabel: '1..*',
    },
  ],
};

// The label in the middle of a line, on the box layout gave the label.
const renderEdgeLabel: RenderEdgeLabel = edge => (
  <span className='edge-chip'>
    {edge.label}
    {typeof edge.meta?.perDay === 'number' ? ` · ${edge.meta.perDay}/day` : ''}
  </span>
);

// The labels at a line's ends. `end` says which: `fromLabel` is drawn at
// the `from` end, `toLabel` at the `to` end.
const renderEndLabel: RenderEndLabel = (edge, end) => (
  <span className='end-count' title={`${end} end`}>
    {end === 'from' ? edge.fromLabel : edge.toLabel}
  </span>
);

// A frame's title, on the box of the title's backing, from its start. The
// box is sized for the title's own text, so the label holds the region as
// words too: the chip then has the room the words had.
const renderFrameTitle: RenderFrameTitle = group => (
  <span className='frame-title'>
    {group.label?.replace(/ \(.*\)$/, '')}
    <span>{String(group.meta?.region ?? '')}</span>
  </span>
);

export function ContentLabels() {
  return (
    <Diagram
      doc={shop}
      renderEdgeLabel={renderEdgeLabel}
      renderEndLabel={renderEndLabel}
      renderFrameTitle={renderFrameTitle}
      title='Labels and a title of your own'
    />
  );
}
