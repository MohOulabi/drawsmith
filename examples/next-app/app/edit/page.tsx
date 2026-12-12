import type { DiagramDoc } from '@drawsmith/core';
import { EditCanvas } from './edit-canvas';

// A small document, given from the server to a client component that
// edits it. The canvas is rendered on the server as an empty box of the
// size it will have, and draws once it is in the browser.
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'order', label: 'Order placed', x: 0, y: 0 },
    { id: 'pay', label: 'Payment taken', x: 220, y: 0 },
    { id: 'ship', label: 'Shipped', x: 440, y: 0 },
  ],
  edges: [
    { id: 'e1', from: 'order', to: 'pay' },
    { id: 'e2', from: 'pay', to: 'ship' },
  ],
};

export default function Page() {
  return (
    <article>
      <h1>Edited in the browser</h1>
      <p>Select a node and move it with the arrow keys.</p>
      <EditCanvas doc={DOC} name='sized' className='diagram tall' />
      <p>The same, in a box given no height.</p>
      <EditCanvas doc={DOC} name='unsized' className='diagram' />
      <p>
        And in a box given only a smaller min-height, which its own height
        meets.
      </p>
      <EditCanvas doc={DOC} name='floor' className='diagram floor' />
    </article>
  );
}
