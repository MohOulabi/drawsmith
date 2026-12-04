'use client';

import {
  ARROW_HEADS,
  type ArrowHead,
  ROUTINGS,
  type Routing,
  SIDES,
} from '@drawsmith/core';
import { useCommand, useEdgeEnds, useStyle } from '@drawsmith/react/edit';

export function LineControls() {
  const ends = useEdgeEnds();
  const { values, setStyle } = useStyle();
  const clearBends = useCommand('clearWaypoints');

  // [!mark none:3]
  if (ends.id === null) {
    return <p className='mb-2'>Select a line to change it.</p>;
  }

  // [!mark read:4] [!note A field the document leaves out reads null, and the diagram's default is drawn.]
  const routing =
    typeof values.routing === 'string' ? values.routing : 'orthogonal';
  const head = typeof values.toHead === 'string' ? values.toHead : 'solid';
  const side = ends.from?.port ?? 'auto';

  return (
    <div className='mb-2 flex flex-wrap gap-3'>
      {/* [!mark routing:13] */}
      <label>
        Routing{' '}
        <select
          value={routing}
          onChange={e => setStyle({ routing: e.target.value as Routing })}
        >
          {ROUTINGS.map(r => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      {/* [!mark head:13] */}
      <label>
        End{' '}
        <select
          value={head}
          onChange={e => setStyle({ toHead: e.target.value as ArrowHead })}
        >
          {ARROW_HEADS.map(h => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
      </label>
      {/* [!mark side:20] */}
      <label>
        Leaves from{' '}
        <select
          value={side}
          disabled={!ends.enabled || !ends.from?.sided}
          onChange={e =>
            // [!note null gives the end back to the router.]
            ends.setPort(
              'from',
              e.target.value === 'auto' ? null : e.target.value
            )
          }
        >
          <option value='auto'>any side</option>
          {SIDES.map(s => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      {/* [!mark bends:7] */}
      <button
        type='button'
        onClick={() => clearBends.run()}
        disabled={!clearBends.enabled}
      >
        Clear bends
      </button>
    </div>
  );
}
