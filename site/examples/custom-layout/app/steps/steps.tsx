'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { useMemo, useState } from 'react';
import { gridLayout } from '../../lib/grid-layout';

// [!mark list] [!note Made once, outside any component. A new array on every render would lay the diagram out again each time.]
const LAYOUTS = [gridLayout({ columns: 3 })];

const FIRST = ['Order', 'Payment', 'Stock', 'Packing'];
const MORE = ['Courier', 'Delivery', 'Review', 'Refund'];

// Each step joined to the next, and the last back to the first. No node
// has a place: the layout gives every one.
function stepsDoc(steps: string[]): DiagramDoc {
  const last = steps[steps.length - 1] as string;
  return {
    version: 1,
    nodes: steps.map(label => ({ id: label, label })),
    edges: [
      ...steps.slice(1).map((label, i) => ({
        id: `${steps[i]}-${label}`,
        from: steps[i] as string,
        to: label,
      })),
      ...(steps.length > 2
        ? [{ id: 'back', from: last, to: steps[0] as string, label: 'again' }]
        : []),
    ],
  };
}

export function Steps() {
  const [steps, setSteps] = useState(FIRST);
  const doc = useMemo(() => stepsDoc(steps), [steps]);
  const next = MORE.find(label => !steps.includes(label));
  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button
          type='button'
          disabled={!next}
          onClick={() => next && setSteps([...steps, next])}
        >
          Add a step
        </button>
        <button
          type='button'
          disabled={steps.length < 3}
          onClick={() => setSteps(steps.filter((_, i) => i !== 1))}
        >
          Remove the second step
        </button>
        <button type='button' onClick={() => setSteps(FIRST)}>
          Start again
        </button>
      </div>
      {/* [!mark diagram:7] */}
      <Diagram
        doc={doc}
        layouts={LAYOUTS}
        defaultLayout='custom:grid' // [!note Every document that names no layout gets the grid. The document itself is never changed.]
        title='Steps in a grid'
        style={{ height: 340 }}
      />
    </div>
  );
}
