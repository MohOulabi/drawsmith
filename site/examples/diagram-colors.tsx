'use client';

import type { Colors } from '@drawsmith/core/theme';
import { Diagram } from '@drawsmith/react';
import { useState } from 'react';

const source = `flowchart LR
  read[Read] --> think{Clear?}
  think -->|Yes| write[Write]
  think -->|No| read`;

const CHOICES: readonly Colors[] = ['page', 'light', 'dark', 'system'];

// `colors` says where the diagram's light or dark comes from: the page
// (the default), one mode always, or the reader's system setting.
export function DiagramColors() {
  const [colors, setColors] = useState<Colors>('page');
  return (
    <div>
      <fieldset className='mb-2 flex min-w-0 flex-wrap gap-2'>
        <legend className='sr-only'>Colours</legend>
        {CHOICES.map(choice => (
          <button
            key={choice}
            type='button'
            aria-pressed={choice === colors}
            onClick={() => setColors(choice)}
          >
            {choice}
          </button>
        ))}
      </fieldset>
      <Diagram source={source} colors={colors} title='Reading and writing' />
    </div>
  );
}
