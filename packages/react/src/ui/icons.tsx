/* Small stroked icons for the kit's default controls, drawn in
   `currentColor` on a 24 unit grid. They are decoration: every control
   that shows one has an accessible name of its own. */

import type { ReactElement } from 'react';

const PATHS = {
  select: 'M6 3l12 9-5.5 1.2L15 19l-2.6 1.2-2.6-5.8L6 18z',
  connect: 'M5 19L19 5M19 5h-6M19 5v6M5 19a1.5 1.5 0 1 0 0-.01',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  duplicate: 'M8 8h12v12H8zM4 16V4h12',
  group: 'M3 3h4M17 3h4v4M21 17v4h-4M7 21H3v-4M3 7V3M8 8h8v8H8z',
  frame: 'M3 7h18M3 3h18v18H3zM7 3v4',
  forward: 'M4 14h10v6H4zM10 4h10v10h-6',
  backward: 'M10 4h10v10H10zM4 10h6M4 10v10h10v-6',
  lock: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 7.5-2',
  zoomIn: 'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M15 15l6 6M7 10h6M10 7v6',
  zoomOut: 'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M15 15l6 6M7 10h6',
  fit: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M8 8h8v8H8z',
  search: 'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M15 15l6 6',
  route: 'M4 18h5V6h6v12h5',
  cut: 'M6 3a3 3 0 1 0 0 .01M6 15a3 3 0 1 0 0 .01M8 7l12 12M8 17L20 5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  more: 'M6 9l6 6 6-6',
  next: 'M9 6l6 6-6 6',
  node: 'M4 6h16v12H4z',
  front: 'M9 9h11v11H9zM4 15V4h11',
  back: 'M4 4h11v11H4zM20 9v11H9',
  hide: 'M3 3l18 18M10 5.2A9 9 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9 9 0 0 0 5.4-1.6',
  show: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  alignLeft: 'M4 3v18M8 7h12v4H8zM8 14h7v4H8z',
  alignCenterX: 'M12 3v18M6 7h12v4H6zM8 14h8v4H8z',
  alignRight: 'M20 3v18M4 7h12v4H4zM9 14h7v4H9z',
  alignTop: 'M3 4h18M7 8h4v12H7zM14 8h4v7h-4z',
  alignMiddleY: 'M3 12h18M7 6h4v12H7zM14 8h4v8h-4z',
  alignBottom: 'M3 20h18M7 4h4v12H7zM14 9h4v7h-4z',
  spaceAcross: 'M4 3v18M20 3v18M9 7h6v10H9z',
  spaceDown: 'M3 4h18M3 20h18M7 9h10v6H7z',
  map: 'M3 5h18v14H3zM12 9h6v6h-6z',
  command: 'M4 6h16M4 12h10M4 18h6',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  upload: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  panelStart: 'M3 4h18v16H3zM9 4v16',
  panelEnd: 'M3 4h18v16H3zM15 4v16',
  tidy: 'M9 3h6v4H9zM3 17h6v4H3zM15 17h6v4h-6zM12 7v5M6 17v-5h12v5',
} as const;

/** Icons that point along the line of reading, drawn mirrored right to
 *  left by the stylesheet. */
const FLIPS: readonly string[] = [
  'undo',
  'redo',
  'next',
  'panelStart',
  'panelEnd',
];

/** The name of a built-in icon. */
export type UiIconName = keyof typeof PATHS;

/** Every built-in icon's name. */
export const UI_ICON_NAMES: readonly UiIconName[] = Object.keys(
  PATHS
) as UiIconName[];

/** Props of `UiIcon`. */
export interface UiIconProps {
  name: UiIconName;
  /** Width and height in pixels. Default 16. */
  size?: number;
  className?: string;
}

/** A built-in icon, hidden from assistive technology. */
export function UiIcon(props: UiIconProps): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      className={
        props.className
          ? `drawsmith-ui-icon ${props.className}`
          : 'drawsmith-ui-icon'
      }
      viewBox='0 0 24 24'
      width={size}
      height={size}
      fill='none'
      stroke='currentColor'
      strokeWidth={1.75}
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      focusable='false'
      data-flip={FLIPS.includes(props.name) ? '' : undefined}
    >
      <path d={PATHS[props.name]} />
    </svg>
  );
}
