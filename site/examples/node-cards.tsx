'use client';

import { Diagram, type RenderNode } from '@drawsmith/react';

// Each person drawn as a small card of your own, on the box layout gave
// the node. The shape stays the engine's: lines end on it, and a picture
// or a server draws it with its plain label.
const people = {
  version: 1,
  kind: 'org',
  nodes: [
    { id: 'ana', label: 'Ana Ruiz', w: 168, h: 64, meta: { role: 'Lead' } },
    { id: 'sam', label: 'Sam Lee', w: 168, h: 64, meta: { role: 'Design' } },
    { id: 'kai', label: 'Kai Ito', w: 168, h: 64, meta: { role: 'Build' } },
  ],
  edges: [
    { id: 'a', from: 'ana', to: 'sam' },
    { id: 'b', from: 'ana', to: 'kai' },
  ],
};

// Called while the view renders, not as a component, so it calls no hooks
// itself. Keep it the same function between renders.
const renderNode: RenderNode = node => (
  <div className='person-card'>
    <b>{node.label}</b>
    <span>{String((node.meta as { role?: string })?.role ?? '')}</span>
  </div>
);

export function NodeCards() {
  return <Diagram doc={people} renderNode={renderNode} title='A team' />;
}
