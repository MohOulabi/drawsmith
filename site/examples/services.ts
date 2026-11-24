import type { DiagramDoc } from '@drawsmith/core';

// A small map of a shop's services, with three kinds of node a page might
// want to draw differently: people (circles), services (marked by their
// stereotype) and queues (marked by the host's own field in `meta`). The
// database and the check are left to the engine.
export const SERVICES: DiagramDoc = {
  version: 1,
  direction: 'TB',
  nodes: [
    { id: 'ana', label: 'Ana Ruiz', shape: 'circle', meta: { role: 'Buyer' } },
    {
      id: 'orders',
      label: 'Orders',
      stereotype: 'service',
      meta: { owner: 'Checkout team', healthy: true },
    },
    { id: 'paid', label: 'Paid?', shape: 'diamond' },
    {
      id: 'mail',
      label: 'Mail queue',
      meta: { shop: { kind: 'queue', waiting: 12 } },
    },
    {
      id: 'billing',
      label: 'Billing',
      stereotype: 'service',
      meta: { owner: 'Money team', healthy: false },
    },
    { id: 'db', label: 'Orders store', shape: 'cylinder' },
  ],
  edges: [
    { id: 'e1', from: 'ana', to: 'orders', label: 'places' },
    { id: 'e2', from: 'orders', to: 'paid' },
    { id: 'e3', from: 'paid', to: 'billing', label: 'no' },
    { id: 'e4', from: 'paid', to: 'mail', label: 'yes' },
    { id: 'e5', from: 'orders', to: 'db' },
  ],
};
