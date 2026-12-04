'use client';

import type { Direction } from '@drawsmith/core';
import { useCommand, useCommands, useDoc } from '@drawsmith/react/edit';

// [!mark directions:6]
const DIRECTIONS: { direction: Direction; label: string }[] = [
  { direction: 'TB', label: 'Down' },
  { direction: 'LR', label: 'Right' },
  { direction: 'BT', label: 'Up' },
  { direction: 'RL', label: 'Left' },
];
// [!note Made once, outside the component, so the hook is given the same list on every render.]
const LAY_OUT_TOWARDS = DIRECTIONS.map(({ direction }) => ({
  name: 'autoLayout',
  args: { direction },
}));

export function LayoutButtons() {
  const { doc } = useDoc();
  // [!mark commands:3]
  const towards = useCommands(LAY_OUT_TOWARDS);
  const autoLayout = useCommand('autoLayout');
  const lock = useCommand('setLocked'); // [!note Locks the selected stages, or unlocks them when they are all locked.]
  return (
    <div className='mb-2 flex flex-wrap gap-2'>
      {/* [!mark direction-buttons:11] */}
      {DIRECTIONS.map(({ direction, label }, i) => (
        <button
          key={direction}
          type='button'
          aria-pressed={(doc.direction ?? 'TB') === direction}
          disabled={!towards[i]?.enabled}
          onClick={() => towards[i]?.run()}
        >
          {label}
        </button>
      ))}
      {/* [!mark auto:7] */}
      <button
        type='button'
        disabled={!autoLayout.enabled}
        onClick={() => autoLayout.run()}
      >
        Auto layout
      </button>
      {/* [!mark lock:3] */}
      <button type='button' disabled={!lock.enabled} onClick={() => lock.run()}>
        Lock
      </button>
    </div>
  );
}
