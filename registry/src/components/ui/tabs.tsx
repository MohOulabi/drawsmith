'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Views of which one is shown, chosen by a row of tabs. */
function Tabs({
  className,
  orientation = 'horizontal',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>): React.JSX.Element {
  return (
    <TabsPrimitive.Root
      data-slot='tabs'
      orientation={orientation}
      className={cn(
        'flex gap-4 data-[orientation=horizontal]:flex-col',
        className
      )}
      {...props}
    />
  );
}

/*
 * The tabs are joined segments in one hairline frame, the chosen one set
 * in ink, as the toggle group is: not a grey track with a raised tab.
 */
function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>): React.JSX.Element {
  return (
    <TabsPrimitive.List
      data-slot='tabs-list'
      className={cn(
        'inline-flex w-fit items-stretch rounded-soft border border-rule-strong bg-ground-raised',
        'data-[orientation=vertical]:flex-col',
        className
      )}
      {...props}
    />
  );
}

/** One tab. */
function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>): React.JSX.Element {
  return (
    <TabsPrimitive.Trigger
      data-slot='tabs-trigger'
      className={cn(
        'relative inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-2 px-3.5 whitespace-nowrap',
        'font-text text-ui font-medium leading-none text-ink select-none',
        'transition-[color,background-color] duration-(--lw-duration-state) ease-calm',
        'not-first:border-s not-first:border-rule-strong',
        'first:rounded-s-[calc(var(--lw-radius-soft)-1px)] last:rounded-e-[calc(var(--lw-radius-soft)-1px)]',
        'outline-none focus-visible:z-10 focus-visible:focus-ring',
        'hover:text-hand-ink',
        'data-[state=active]:bg-ink data-[state=active]:font-semibold data-[state=active]:text-ground data-[state=active]:hover:text-ground',
        'disabled:cursor-not-allowed disabled:text-rule-strong disabled:data-[state=active]:bg-ink-soft disabled:data-[state=active]:text-ground',
        "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

/** What a tab shows. */
function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>): React.JSX.Element {
  return (
    <TabsPrimitive.Content
      data-slot='tabs-content'
      className={cn(
        'flex-1 text-ui outline-none focus-visible:focus-ring',
        className
      )}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
