'use client';

import type { DiagramNode } from '@drawsmith/core';
import type { NodeSizer } from '@drawsmith/core/svg';
import { Diagram, type RenderNode } from '@drawsmith/react';
import { useState } from 'react';
import services from './services.json';
import './service-map.css';

interface Service {
  owner: string;
  healthy: boolean;
}

// [!mark meta:6] [!note Your own data lives under a key of your own in meta.]
function serviceOf(node: DiagramNode): Service | undefined {
  const service = node.meta?.service;
  return service && typeof service === 'object' && !Array.isArray(service)
    ? (service as unknown as Service)
    : undefined;
}

// [!mark control:13]
function Restart({ name }: { name: string }) {
  const [asked, setAsked] = useState(false);
  return (
    <button
      type='button'
      data-drawsmith-own-input='' // [!note Its clicks are its own, so pressing it never pans the view.]
      onClick={() => setAsked(true)}
      disabled={asked}
    >
      {asked ? `Restarting ${name}` : 'Restart'}
    </button>
  );
}

// [!mark render:19]
const renderNode: RenderNode = node => {
  const service = serviceOf(node);
  if (service)
    return (
      <div className='service-card'>
        <b>{node.label}</b>
        <span>{service.owner}</span>
        {!service.healthy && <Restart name={node.label ?? node.id} />}
      </div>
    );
  if (node.shape === 'circle')
    return (
      <div className='person'>
        <b>{node.label?.split(' ')[0]}</b>
        <span>{String(node.meta?.role ?? '')}</span>
      </div>
    );
  // [!note Nothing for the diamond and the cylinder, so they are drawn as usual.]
  return undefined;
};

// [!mark size:5] [!note Layout runs before your cards are on the page, so it is told their size.]
const nodeSize: NodeSizer = node => {
  if (serviceOf(node)) return { w: 170, h: 76 };
  if (node.shape === 'circle') return { w: 84, h: 84 };
  return undefined;
};

export function ServiceMap() {
  return (
    <Diagram
      doc={services}
      renderNode={renderNode} // [!mark props:2]
      nodeSize={nodeSize}
      title='Checkout and the services it needs'
      colors='system'
    />
  );
}
