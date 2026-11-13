'use client';

import { ScrollArea as ScrollAreaPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** A region that scrolls on its own, with a thin bar drawn in the strong
 *  rule. The viewport is a tab stop, so the keys can scroll it, and a named
 *  region when given `aria-label` or `aria-labelledby`. */
function ScrollArea({
  className,
  children,
  'aria-label': label,
  'aria-labelledby': labelledBy,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.Root>): React.JSX.Element {
  return (
    <ScrollAreaPrimitive.Root
      data-slot='scroll-area'
      className={cn('relative overflow-hidden', className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        data-slot='scroll-area-viewport'
        tabIndex={0}
        role={label || labelledBy ? 'region' : undefined}
        aria-label={label}
        aria-labelledby={labelledBy}
        className='size-full rounded-[inherit] outline-none focus-visible:focus-ring-inset'
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
}

/** The bar: a hairline-wide gutter and a square-cornered thumb that turns
 *  to ink while held. */
function ScrollBar({
  className,
  orientation = 'vertical',
  ...props
}: React.ComponentProps<
  typeof ScrollAreaPrimitive.ScrollAreaScrollbar
>): React.JSX.Element {
  return (
    <ScrollAreaPrimitive.ScrollAreaScrollbar
      data-slot='scroll-area-scrollbar'
      orientation={orientation}
      className={cn(
        'flex touch-none p-0.5 select-none',
        'data-[orientation=horizontal]:h-2.5 data-[orientation=horizontal]:flex-col',
        'data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2.5',
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.ScrollAreaThumb
        data-slot='scroll-area-thumb'
        className='relative flex-1 rounded-soft bg-rule-strong hover:bg-ink-soft active:bg-ink'
      />
    </ScrollAreaPrimitive.ScrollAreaScrollbar>
  );
}

export { ScrollArea, ScrollBar };
