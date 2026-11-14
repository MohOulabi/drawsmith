'use client';

import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';

// Nodes that name an icon draw it above their label, and a node of shape
// `icon` is the glyph with its label under it. The set is given once.
const doc = {
  version: 1,
  kind: 'network',
  direction: 'LR',
  nodes: [
    { id: 'user', label: 'People', icon: 'user', shape: 'icon' },
    { id: 'web', label: 'Web app', icon: 'browser' },
    { id: 'api', label: 'API', icon: 'server' },
    { id: 'db', label: 'Orders', icon: 'database', shape: 'cylinder' },
  ],
  edges: [
    { id: 'a', from: 'user', to: 'web' },
    { id: 'b', from: 'web', to: 'api' },
    { id: 'c', from: 'api', to: 'db' },
  ],
};

export function IconNodes() {
  return <Diagram doc={doc} icons={builtinIconSet} title='A small system' />;
}
