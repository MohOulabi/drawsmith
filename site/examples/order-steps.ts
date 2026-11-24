import type { DiagramDoc } from '@drawsmith/core';

// An order's steps, every node a plain box: content of your own fills a
// box exactly, so it is the place to start.
export const ORDER_STEPS: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'cart', label: 'Cart' },
    { id: 'payment', label: 'Payment' },
    { id: 'packing', label: 'Packing' },
    { id: 'shipped', label: 'Shipped' },
  ],
  edges: [
    { id: 'a', from: 'cart', to: 'payment' },
    { id: 'b', from: 'payment', to: 'packing' },
    { id: 'c', from: 'packing', to: 'shipped' },
  ],
};
