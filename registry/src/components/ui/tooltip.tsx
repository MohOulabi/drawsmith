'use client';

import { Tooltip as TooltipPrimitive } from 'radix-ui';
import type * as React from 'react';
import { usePortalContainer } from '@/components/ui/portal-container';
import { cn } from '@/lib/utils';

/** Gives every tooltip inside it the same delays. Wrap the app in one. */
function TooltipProvider({
  delayDuration = 400,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>): React.JSX.Element {
  return (
    <TooltipPrimitive.Provider
      data-slot='tooltip-provider'
      delayDuration={delayDuration}
      {...props}
    />
  );
}

/** A tooltip: a trigger and the words it shows on hover or focus. */
function Tooltip(
  props: React.ComponentProps<typeof TooltipPrimitive.Root>
): React.JSX.Element {
  return <TooltipPrimitive.Root data-slot='tooltip' {...props} />;
}

/** What the tooltip names; usually `asChild` round a button. */
function TooltipTrigger(
  props: React.ComponentProps<typeof TooltipPrimitive.Trigger>
): React.JSX.Element {
  return <TooltipPrimitive.Trigger data-slot='tooltip-trigger' {...props} />;
}

/*
 * The tooltip is drawn as a note on a drawing: ink framed at the line
 * weight on the raised ground, with a leader line and a dot reaching back
 * to what it names, in place of a dark pill with an arrow.
 */
const LEADER = [
  "before:absolute before:content-[''] after:absolute after:size-1 after:rounded-full after:bg-ink after:content-['']",
  'data-[side=right]:before:right-full data-[side=right]:before:top-1/2 data-[side=right]:before:w-3 data-[side=right]:before:border-t data-[side=right]:before:border-ink',
  'data-[side=right]:after:right-[calc(100%+10px)] data-[side=right]:after:top-[calc(50%-2px)]',
  'data-[side=left]:before:left-full data-[side=left]:before:top-1/2 data-[side=left]:before:w-3 data-[side=left]:before:border-t data-[side=left]:before:border-ink',
  'data-[side=left]:after:left-[calc(100%+10px)] data-[side=left]:after:top-[calc(50%-2px)]',
  'data-[side=bottom]:before:bottom-full data-[side=bottom]:before:left-1/2 data-[side=bottom]:before:h-3 data-[side=bottom]:before:border-s data-[side=bottom]:before:border-ink',
  'data-[side=bottom]:after:bottom-[calc(100%+10px)] data-[side=bottom]:after:left-[calc(50%-1.5px)]',
  'data-[side=top]:before:top-full data-[side=top]:before:left-1/2 data-[side=top]:before:h-3 data-[side=top]:before:border-s data-[side=top]:before:border-ink',
  'data-[side=top]:after:top-[calc(100%+10px)] data-[side=top]:after:left-[calc(50%-1.5px)]',
];

/** The words, framed in ink with a leader line to the trigger. */
function TooltipContent({
  className,
  sideOffset = 14,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>): React.JSX.Element {
  return (
    <TooltipPrimitive.Portal container={usePortalContainer()}>
      <TooltipPrimitive.Content
        data-slot='tooltip-content'
        sideOffset={sideOffset}
        className={cn(
          'relative z-50 inline-flex w-fit max-w-xs items-center gap-2.5 rounded-soft edge-line border-ink bg-ground-raised px-2.5 py-1',
          'text-meta font-medium leading-[1.3] text-ink whitespace-nowrap has-[kbd]:pe-1.5',
          'float-motion',
          LEADER,
          className
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
