// The app's icons, drawn in strokes on a 24-unit grid in the current
// colour. Each step type has one; the rest are for the controls.

import type * as React from 'react';
import type { StepTypeName } from '../flow/step-types';

const PATHS = {
  webhook: 'M13 3 4.5 13.5H11L10 21l8.5-10.5H12L13 3Z',
  schedule: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  http: 'M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  condition: 'M12 3 21 12 12 21 3 12Z',
  delay: 'M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9',
  transform:
    'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  compose: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
  approval:
    'M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM16 10l2 2 4-4',
  notify:
    'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 20a1.9 1.9 0 0 0 3.4 0',
  play: 'M7 4.5v15l12-7.5-12-7.5Z',
  stop: 'M6 6h12v12H6Z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  chevron: 'm9 6 6 6-6 6',
  check: 'M5 12.5 10 17l9-10',
  cross: 'M6 6l12 12M18 6 6 18',
  pause: 'M8 5v14M16 5v14',
  sun: 'M12 3v2M12 19v2M5.6 5.6 7 7M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4 7 17M17 7l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  braces:
    'M8 4H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1M16 4h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1',
  copy: 'M9 9h10v10H9ZM5 15V5h10',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  dot: 'M12 12h0',
  flask:
    'M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21.5h11.6a2 2 0 0 0 1.7-3L14 9V3M7 15h10',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 16,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}): React.JSX.Element {
  return (
    <svg
      aria-hidden='true'
      focusable='false'
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={1.75}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A step type's icon. */
export function TypeIcon({
  type,
  size,
}: {
  type: StepTypeName;
  size?: number;
}): React.JSX.Element {
  return <Icon name={type} {...(size ? { size } : {})} />;
}

/** The app's mark: a thread wound between two ends. */
export function Mark(): React.JSX.Element {
  return (
    <svg
      aria-hidden='true'
      width='22'
      height='22'
      viewBox='0 0 24 24'
      className='brand-mark'
    >
      <rect width='24' height='24' rx='7' fill='var(--accent)' />
      <path
        d='M7 7h6a2.5 2.5 0 0 1 0 5h-2a2.5 2.5 0 0 0 0 5h6'
        fill='none'
        stroke='var(--accent-ink)'
        strokeWidth='2'
        strokeLinecap='round'
      />
      <circle cx='7' cy='7' r='1.6' fill='var(--accent-ink)' />
      <circle cx='17' cy='17' r='1.6' fill='var(--accent-ink)' />
    </svg>
  );
}
