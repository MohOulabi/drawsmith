import { cva } from 'class-variance-authority';
import { Toggle as TogglePrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** The looks a toggle comes in. */
export interface ToggleVariantProps {
  size?: 'default' | 'sm' | 'icon' | null;
}

/*
 * A toggle is a ghost button that stays framed while it is on: the frame
 * drawn at the line weight in ink, so on reads by its frame and not by a
 * colour. Hover is the hand's, as on every control.
 */
const toggleVariants: (props?: ToggleVariantProps) => string = cva(
  [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-soft edge-line border-transparent bg-transparent',
    'font-text text-ui font-medium leading-none text-ink select-none',
    'transition-[color,background-color,border-color] duration-(--lw-duration-state) ease-calm',
    'outline-none focus-visible:focus-ring',
    'hover:border-rule hover:bg-ground-raised hover:text-hand-ink',
    'active:bg-hand-wash',
    'data-[state=on]:border-ink data-[state=on]:bg-ground-raised',
    'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-transparent disabled:text-rule-strong',
    "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-5",
  ],
  {
    variants: {
      size: {
        default: 'h-8 min-w-8 px-2',
        sm: 'h-7 min-w-7 px-1.5 text-meta',
        icon: 'size-8',
      },
    },
    defaultVariants: { size: 'default' },
  }
);

/** A control that is on or off, such as snapping to the grid. */
function Toggle({
  className,
  size = 'default',
  ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> &
  ToggleVariantProps): React.JSX.Element {
  return (
    <TogglePrimitive.Root
      data-slot='toggle'
      className={cn(toggleVariants({ size }), className)}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
