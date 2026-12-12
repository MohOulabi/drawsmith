'use client';

import { useCommand, useDoc, useSelection } from '@drawsmith/react/edit';

export function TurnButtons() {
  const { ids } = useSelection();
  const { doc } = useDoc();
  // [!mark angle:3] [!note A node with no angle is upright, which is 0.]
  const node =
    ids.length === 1 ? doc.nodes.find(n => n.id === ids[0]) : undefined;
  const angle = node?.angle ?? 0;

  // [!mark commands:3] [!note Each sets an angle on the selection, as one undo step.]
  const left = useCommand('rotate', { angle: (angle + 270) % 360 });
  const right = useCommand('rotate', { angle: (angle + 90) % 360 });
  const upright = useCommand('rotate', { angle: 0 });
  // [!mark flips:2] [!note Each mirrors the selection one way, as one undo step.]
  const across = useCommand('flip', { axis: 'h' });
  const down = useCommand('flip', { axis: 'v' });

  if (!node) return <p className='mb-2'>Select one stage to turn it.</p>;

  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark buttons:17] */}
      <button type='button' onClick={() => left.run()} disabled={!left.enabled}>
        Turn left
      </button>
      <button
        type='button'
        onClick={() => right.run()}
        disabled={!right.enabled}
      >
        Turn right
      </button>
      <button
        type='button'
        onClick={() => upright.run()}
        disabled={!upright.enabled}
      >
        Upright
      </button>
      {/* [!mark flip-buttons:14] */}
      <button
        type='button'
        onClick={() => across.run()}
        disabled={!across.enabled}
      >
        Flip across
      </button>
      <button type='button' onClick={() => down.run()} disabled={!down.enabled}>
        Flip down
      </button>
      <span>
        {node.label} is turned {angle} degrees
      </span>
    </div>
  );
}
