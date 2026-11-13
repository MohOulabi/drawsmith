import type * as React from 'react';
import { cn } from '@/lib/utils';

/** What every Lineweight icon takes. */
export interface IconProps
  extends Omit<React.ComponentProps<'svg'>, 'children'> {
  /** Width and height in pixels; 20 by default, the grid the set is drawn
   *  on. */
  size?: number | string;
  /** A name for assistive technology. Without one the icon is hidden from
   *  it, as an icon beside words or inside a named control should be. */
  title?: string;
}

interface IconBaseProps extends IconProps {
  /** Turns the icon round in a right-to-left page, for icons whose
   *  meaning has a direction: undo, redo, forward. */
  mirror?: boolean;
  children: React.ReactNode;
}

/**
 * The frame every icon is drawn in: a 20 unit grid, the drawing's own pen
 * (1.4 units, the line weight), butt ends and mitred corners, in
 * `currentColor`.
 */
export function Icon({
  size = 20,
  title,
  mirror = false,
  className,
  children,
  ...props
}: IconBaseProps): React.JSX.Element {
  return (
    // A titled icon is named by its <title>; an untitled one is hidden.
    // biome-ignore lint/a11y/noSvgWithoutTitle: the title is given or the icon is hidden
    <svg
      xmlns='http://www.w3.org/2000/svg'
      viewBox='0 0 20 20'
      width={size}
      height={size}
      fill='none'
      stroke='currentColor'
      strokeWidth={1.4}
      strokeLinecap='butt'
      strokeLinejoin='miter'
      data-slot='icon'
      data-mirror={mirror || undefined}
      className={cn('shrink-0', mirror && 'rtl:-scale-x-100', className)}
      {...(title
        ? { role: 'img', 'aria-label': title }
        : { 'aria-hidden': true, focusable: false })}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}
