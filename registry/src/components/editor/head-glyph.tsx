import type * as React from 'react';
import type { HeadName } from '@/components/editor/labels';
import { cn } from '@/lib/utils';

/** What each head draws at the end of a line 28 units long at y 6, and
 *  where the line stops short of it. `fill` heads are drawn solid in the
 *  line's colour, `hollow` ones on the ground. */
const HEADS: Readonly<
  Record<
    HeadName,
    { d: string; stop: number; paint: 'fill' | 'hollow' | 'line' }
  >
> = {
  none: { d: '', stop: 26, paint: 'line' },
  solid: { d: 'M26 6L18 2.5V9.5Z', stop: 19, paint: 'fill' },
  open: { d: 'M19 2.5L26 6L19 9.5', stop: 26, paint: 'line' },
  triangle: { d: 'M26 6L18 2.5V9.5Z', stop: 18, paint: 'hollow' },
  diamond: { d: 'M26 6L21 2.8L16 6L21 9.2Z', stop: 16, paint: 'hollow' },
  diamondFilled: { d: 'M26 6L21 2.8L16 6L21 9.2Z', stop: 16, paint: 'fill' },
  circle: {
    d: 'M26 6A3.5 3.5 0 1 1 19 6A3.5 3.5 0 1 1 26 6Z',
    stop: 19,
    paint: 'hollow',
  },
  dot: { d: 'M26 6A3 3 0 1 1 20 6A3 3 0 1 1 26 6Z', stop: 20, paint: 'fill' },
  cross: { d: 'M18.5 2.5L23.5 9.5M23.5 2.5L18.5 9.5', stop: 26, paint: 'line' },
  bar: { d: 'M23 2V10', stop: 26, paint: 'line' },
  lollipop: { d: 'M23.5 2.5A3.5 3.5 0 0 0 23.5 9.5', stop: 20, paint: 'line' },
  one: { d: 'M22 2.5V9.5M19 2.5V9.5', stop: 26, paint: 'line' },
  zeroOrOne: {
    d: 'M23 2.5V9.5M19.5 6A2.5 2.5 0 1 1 14.5 6A2.5 2.5 0 1 1 19.5 6Z',
    stop: 14.5,
    paint: 'hollow',
  },
  oneOrMany: { d: 'M20 6L26 2M20 6L26 10M18 2.5V9.5', stop: 26, paint: 'line' },
  zeroOrMany: {
    d: 'M20 6L26 2M20 6L26 10M17.5 6A2.5 2.5 0 1 1 12.5 6A2.5 2.5 0 1 1 17.5 6Z',
    stop: 12.5,
    paint: 'hollow',
  },
};

/** What `HeadGlyph` takes. */
export interface HeadGlyphProps {
  /** The head. */
  head: HeadName;
  /** Which end of the line it is drawn at: `end` on the right, `start` on
   *  the left. Heads are drawn as a line runs, whatever the page's
   *  direction. */
  end?: 'start' | 'end';
  className?: string;
}

/**
 * A picture of an edge's end: a short line with the head at one end,
 * so a picker shows the arrowhead itself and not only its name. Drawn in
 * the text colour at the line weight.
 */
export function HeadGlyph({
  head,
  end = 'end',
  className,
}: HeadGlyphProps): React.JSX.Element {
  const shape = HEADS[head];
  return (
    <svg
      data-slot='head-glyph'
      data-head={head}
      viewBox='0 0 28 12'
      width={28}
      height={12}
      aria-hidden='true'
      focusable='false'
      className={cn('shrink-0 overflow-visible', className)}
      fill='none'
      stroke='currentColor'
      strokeWidth={1.4}
    >
      <g transform={end === 'start' ? 'matrix(-1 0 0 1 28 0)' : undefined}>
        <path d={`M2 6H${shape.stop}`} />
        {shape.d ? (
          <path
            d={shape.d}
            fill={
              shape.paint === 'fill'
                ? 'currentColor'
                : shape.paint === 'hollow'
                  ? 'var(--lw-ground-raised)'
                  : 'none'
            }
            strokeLinejoin='miter'
          />
        ) : null}
      </g>
    </svg>
  );
}
