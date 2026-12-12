/*
 * The live part of each card: the figure and its sparkline, laid over the
 * right of the card the shape leaves free. The library draws the card,
 * its spine, icon and words (`under: 'all'`), so they are measured, are
 * in every export and stay sharp at every zoom; this layer only adds what
 * changes every two seconds. Each figure listens to its own reading, so a
 * tick renders the figures and nothing else.
 */

import type { DiagramNode } from '@drawsmith/core';
import type { ContentState, HostContent, RenderNode } from '@drawsmith/react';
import { formatReading } from '../data/health';
import { serviceById } from '../data/system';
import { useReading } from './live';
import { FIGURE, sparkPath } from './spark';

function LiveFigure({ id }: { id: string }) {
  const reading = useReading(id);
  const service = serviceById(id);
  if (!reading || !service) return null;
  const { w, h } = FIGURE.spark;
  return (
    <div className='card-live' data-status={reading.status}>
      <span className='card-figure'>
        {formatReading(service, reading.value)}
      </span>
      <svg
        className='card-spark'
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        aria-hidden='true'
      >
        <path d={sparkPath(reading.history, w, h)} />
      </svg>
    </div>
  );
}

/** Written outside any component, so the diagram is handed the same
 *  function on every render and draws no card again for nothing. */
export const renderCard: RenderNode = (
  node: DiagramNode,
  state: ContentState
): HostContent | undefined => {
  if (!serviceById(node.id)) return undefined;
  const faded = state.mark?.split(' ').includes('dim');
  return {
    under: 'all',
    content: (
      <div className={faded ? 'card-layer is-faded' : 'card-layer'}>
        <LiveFigure id={node.id} />
      </div>
    ),
  };
};
