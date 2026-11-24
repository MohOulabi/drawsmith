'use client';

import { Diagram } from '@drawsmith/react';

// An icon the document carries itself: path data under `icons`, named by
// a node as `doc:<id>`. No icon set is given to the viewer, and the mark
// is drawn all the same, here, on a server and in an export.
const doc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'shop', label: 'Our shop', icon: 'doc:mark', shape: 'icon' },
    { id: 'orders', label: 'Orders', icon: 'doc:mark' },
    // The same glyph in the node's colour: `doc:plain` leaves out
    // `colors: 'keep'`.
    {
      id: 'ledger',
      label: 'Ledger',
      icon: 'doc:plain',
      style: { color: 'teal' },
    },
  ],
  edges: [
    { id: 'a', from: 'shop', to: 'orders' },
    { id: 'b', from: 'orders', to: 'ledger' },
  ],
  icons: [
    {
      id: 'mark',
      viewBox: [0, 0, 24, 24],
      paths: [
        { d: 'M2 2h20v20H2z', paint: 'fill', color: '#e11d48' },
        {
          d: 'M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z',
          paint: 'fill',
          color: '#fde047',
        },
      ],
      colors: 'keep',
    },
    {
      id: 'plain',
      viewBox: [0, 0, 24, 24],
      paths: [
        { d: 'M3 3h18v18H3z', paint: 'stroke', strokeWidth: 2 },
        { d: 'M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z', paint: 'fill' },
      ],
    },
  ],
};

export function IconInDocument() {
  return <Diagram doc={doc} title='Icons the document carries' />;
}
