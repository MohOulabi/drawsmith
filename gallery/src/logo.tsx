import * as React from 'react';

/** The logo: a block with a D cut out of it, its stem a node and its bowl
 *  one route back to it. */
export function Logo({ size = 22 }: { size?: number }): React.JSX.Element {
  const id = React.useId();
  return (
    <svg width={size} height={size} viewBox='0 0 16 16' aria-hidden='true'>
      <mask
        id={id}
        maskUnits='userSpaceOnUse'
        x='0'
        y='0'
        width='16'
        height='16'
      >
        <rect width='16' height='16' fill='#fff' />
        <rect x='3' y='3' width='3' height='10' fill='#000' />
        <path
          d='M6 4H9A3 3 0 0 1 12 7V9A3 3 0 0 1 9 12H9'
          fill='none'
          stroke='#000'
          strokeWidth='2'
        />
        <path d='M6 12L9.5 9.5V14.5Z' fill='#000' />
      </mask>
      <rect
        width='16'
        height='16'
        rx='1.5'
        fill='currentColor'
        mask={`url(#${id})`}
      />
    </svg>
  );
}
