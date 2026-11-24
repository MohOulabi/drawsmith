'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { useMemo, useState } from 'react';
import { gridLayout } from './grid-layout';

// Made once, outside any component, so the list is checked once.
const LAYOUTS = [gridLayout({ columns: 3 })];

const FIRST = ['Order', 'Payment', 'Stock', 'Packing'];
const MORE = ['Courier', 'Delivery', 'Review', 'Refund'];

// Every document here that names no layout is laid out by the grid. The
// document itself is never given a `layout`.
export function OwnLayout() {
  const [steps, setSteps] = useState(FIRST);
  const doc = useMemo<DiagramDoc>(
    () => ({
      version: 1,
      nodes: steps.map(label => ({ id: label, label })),
      edges: [
        // Each step to the next: the grid draws those between neighbours.
        ...steps.slice(1).map((label, i) => ({
          id: `${steps[i]}-${label}`,
          from: steps[i] as string,
          to: label,
        })),
        // One line across the grid, which the router draws.
        ...(steps.length > 2
          ? [
              {
                id: 'back',
                from: steps[steps.length - 1] as string,
                to: steps[0] as string,
                label: 'again',
              },
            ]
          : []),
      ],
    }),
    [steps]
  );
  const next = MORE.find(label => !steps.includes(label));
  return (
    <div>
      <div className='example-controls' role='toolbar' aria-label='Steps'>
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
      <Diagram
        doc={doc}
        layouts={LAYOUTS}
        defaultLayout='custom:grid'
        title='Steps in a grid'
        style={{ height: 340 }}
      />
    </div>
  );
}
