'use client';

import { RailItem } from '@/components/lineweight/editor/tool-rail';

// [!mark stamps:16] [!note Each item arms the canvas: a click there places the stage, and a drag from the rail drops it.]
export function RailStamps() {
  return (
    <>
      <RailItem
        spec={{ label: 'Step', shape: 'round' }}
        label='A step'
        icon={<span aria-hidden>S</span>}
      />
      <RailItem
        spec={{ label: 'Question?', shape: 'diamond' }}
        label='A question'
        icon={<span aria-hidden>Q</span>}
      />
    </>
  );
}
