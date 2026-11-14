// The editor's grid, drawn behind the diagram while the document shows
// one: a single SVG pattern filling the canvas, moved with the view by its
// transform, so it costs nothing while things are dragged. Dots and lines
// keep one screen pixel at every zoom, and the grid fades out as its cells
// shrink below a few pixels rather than turning the canvas grey. It is
// the editor's own drawing: never in the scene, so never in an export or
// the viewer.

import type { DiagramStore, EditorGrid } from '@drawsmith/core/edit';
import { editorGrid } from '@drawsmith/core/edit';
import {
  type ReactElement,
  type Ref,
  useMemo,
  useSyncExternalStore,
} from 'react';
import type { Viewport } from '../editor/viewport';

/** Cells smaller than this on screen, in pixels, are not drawn; the grid
 *  is drawn whole from twice this. */
const FADE_BELOW = 4;

/** The grid of a store's document, as `style:size`, changing only when
 *  the grid does. */
export function useGrid(store: DiagramStore): EditorGrid {
  const key = useSyncExternalStore(
    store.subscribe,
    () => {
      const g = editorGrid(store.getState().doc);
      return `${g.style}:${g.size}`;
    },
    () => 'none:0'
  );
  return useMemo(() => {
    const [style, size] = key.split(':');
    return { style: style as EditorGrid['style'], size: Number(size) };
  }, [key]);
}

/** Places a drawn grid for a view: the pattern follows the pan and zoom,
 *  its ticks stay one pixel wide, and it fades out when cells get small. */
export function placeGrid(
  layer: SVGElement | null,
  grid: EditorGrid,
  view: Viewport
): void {
  if (!layer || grid.style === 'none') return;
  const pattern = layer.querySelector('pattern');
  const tick = layer.querySelector('[data-drawsmith-grid-tick]');
  const fill = layer.querySelector('rect');
  if (!pattern || !tick || !fill) return;
  const z = view.zoom;
  const half = grid.size / 2;
  // The pattern's ticks sit in the middle of its tile, so they are never
  // cut at its edge; the tile is moved back by half a cell.
  pattern.setAttribute(
    'patternTransform',
    `translate(${view.x} ${view.y}) scale(${z}) translate(${-half} ${-half})`
  );
  if (grid.style === 'dots') tick.setAttribute('r', String(1 / z));
  else tick.setAttribute('stroke-width', String(1 / z));
  const cell = grid.size * z;
  const fade = Math.min(1, Math.max(0, (cell - FADE_BELOW) / FADE_BELOW));
  fill.setAttribute('opacity', String(fade));
}

/** The grid layer: nothing when the grid is off. The canvas places it
 *  with `placeGrid` whenever the view or the grid changes. */
export function GridLayer(props: {
  id: string;
  grid: EditorGrid;
  ref: Ref<SVGGElement>;
}): ReactElement | null {
  const { id, grid, ref } = props;
  if (grid.style === 'none') return null;
  const half = grid.size / 2;
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in the grid takes focus; the canvas does
    <g
      ref={ref}
      className='drawsmith-grid'
      aria-hidden='true'
      pointerEvents='none'
    >
      <defs>
        <pattern
          id={id}
          patternUnits='userSpaceOnUse'
          width={grid.size}
          height={grid.size}
        >
          {grid.style === 'dots' ? (
            <circle
              data-drawsmith-grid-tick=''
              cx={half}
              cy={half}
              r={1}
              fill='var(--drawsmith-muted)'
              opacity={0.55}
            />
          ) : (
            <path
              data-drawsmith-grid-tick=''
              d={`M${half} 0V${grid.size}M0 ${half}H${grid.size}`}
              fill='none'
              stroke='var(--drawsmith-muted)'
              strokeWidth={1}
              opacity={0.22}
            />
          )}
        </pattern>
      </defs>
      <rect width='100%' height='100%' fill={`url(#${id})`} />
    </g>
  );
}
