'use client';

import { Popover as PopoverPrimitive } from 'radix-ui';
import type * as React from 'react';
import { usePortalContainer } from '@/components/ui/portal-container';
import { cn } from '@/lib/utils';

/** A panel that opens beside a button and stays until dismissed. */
function Popover(
  props: React.ComponentProps<typeof PopoverPrimitive.Root>
): React.JSX.Element {
  return <PopoverPrimitive.Root data-slot='popover' {...props} />;
}

/** The button that opens the panel. */
function PopoverTrigger(
  props: React.ComponentProps<typeof PopoverPrimitive.Trigger>
): React.JSX.Element {
  return <PopoverPrimitive.Trigger data-slot='popover-trigger' {...props} />;
}

/*
 * A floating panel: the float ground in a hairline frame at the strong
 * rule, square cornered, with no shadow; it is told from the page by its
 * frame and its ground.
 */
function PopoverContent({
  className,
  align = 'center',
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>): React.JSX.Element {
  return (
    <PopoverPrimitive.Portal container={usePortalContainer()}>
      <PopoverPrimitive.Content
        data-slot='popover-content'
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 flex w-72 origin-(--radix-popover-content-transform-origin) flex-col gap-3 rounded-soft border border-rule-strong bg-ground-float p-3.5 text-ui text-ink outline-none',
          'float-motion',
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

/** Places the panel against something other than the trigger. */
function PopoverAnchor(
  props: React.ComponentProps<typeof PopoverPrimitive.Anchor>
): React.JSX.Element {
  return <PopoverPrimitive.Anchor data-slot='popover-anchor' {...props} />;
}

/** The panel's title and description, together. */
function PopoverHeader({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot='popover-header'
      className={cn('flex flex-col gap-0.5', className)}
      {...props}
    />
  );
}

/** The panel's title. */
function PopoverTitle({
  className,
  ...props
}: React.ComponentProps<'h2'>): React.JSX.Element {
  return (
    <h2
      data-slot='popover-title'
      className={cn('text-meta font-semibold text-ink', className)}
      {...props}
    />
  );
}

/** A sentence under the title. */
function PopoverDescription({
  className,
  ...props
}: React.ComponentProps<'p'>): React.JSX.Element {
  return (
    <p
      data-slot='popover-description'
      className={cn('text-meta text-ink-soft', className)}
      {...props}
    />
  );
}

export {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
};
