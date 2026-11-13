'use client';

import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * A toggle group is a row of square segments joined by hairlines inside one
 * frame; the segment that is on is set in ink. Used for the language
 * switch, the inspector's shape picker and anything with a few exclusive
 * choices. Arrow keys move between segments, mirrored in a right-to-left
 * page.
 */
function ToggleGroup({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root>): React.JSX.Element {
  return (
    <ToggleGroupPrimitive.Root
      data-slot='toggle-group'
      className={cn(
        'inline-flex w-fit items-stretch rounded-soft border border-rule-strong bg-ground-raised',
        'data-[orientation=vertical]:flex-col',
        className
      )}
      {...props}
    />
  );
}

/** One segment of a toggle group. */
function ToggleGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item>): React.JSX.Element {
  return (
    <ToggleGroupPrimitive.Item
      data-slot='toggle-group-item'
      className={cn(
        'relative inline-flex h-8 min-w-8 flex-1 cursor-pointer items-center justify-center gap-2 px-3.5',
        'font-sans text-ui font-medium leading-none text-ink select-none',
        'transition-[color,background-color] duration-(--lw-duration-state) ease-calm',
        'not-first:border-s not-first:border-rule-strong',
        'first:rounded-s-[calc(var(--lw-radius-soft)-1px)] last:rounded-e-[calc(var(--lw-radius-soft)-1px)]',
        'outline-none focus-visible:z-10 focus-visible:focus-ring',
        'hover:text-hand-ink',
        'data-[state=on]:bg-ink data-[state=on]:font-semibold data-[state=on]:text-ground data-[state=on]:hover:text-ground',
        'disabled:cursor-not-allowed disabled:text-rule-strong disabled:data-[state=on]:bg-ink-soft disabled:data-[state=on]:text-ground',
        "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-5",
        className
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
