'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { useMemo, useState } from 'react';

const LAYOUTS = ['layered', 'tree', 'radial'] as const;
const DIRECTIONS = ['TB', 'LR', 'BT', 'RL'] as const;

// One small org, with no positions: layout places every node.
const people = ['Lead', 'Design', 'Build', 'Test', 'Docs', 'Support'];
const parents = [null, 0, 0, 0, 2, 2];

// The same document laid out three ways. `layout` and `direction` are
// fields of the document, so a saved document keeps them.
export function LayoutSwitch() {
  const [layout, setLayout] = useState<(typeof LAYOUTS)[number]>('tree');
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>('TB');
  const doc = useMemo<DiagramDoc>(
    () => ({
      version: 1,
      kind: 'org',
      layout,
      direction,
      nodes: people.map((label, i) => ({ id: `n${i}`, label })),
      edges: parents.flatMap((parent, i) =>
        parent === null
          ? []
          : [{ id: `e${i}`, from: `n${parent}`, to: `n${i}` }]
      ),
    }),
    [layout, direction]
  );
  return (
    <div>
      <div
        className='mb-2 flex flex-wrap gap-2'
        role='toolbar'
        aria-label='Layout'
      >
        {LAYOUTS.map(l => (
          <button
            key={l}
            type='button'
            aria-pressed={layout === l}
            onClick={() => setLayout(l)}
          >
            {l}
          </button>
        ))}
        {DIRECTIONS.map(d => (
          <button
            key={d}
            type='button'
            aria-pressed={direction === d}
            onClick={() => setDirection(d)}
          >
            {d}
          </button>
        ))}
      </div>
      <Diagram doc={doc} title='A team' style={{ height: 340 }} />
    </div>
  );
}
