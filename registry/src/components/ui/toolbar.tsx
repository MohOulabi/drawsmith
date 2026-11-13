'use client';

import { Toolbar as ToolbarPrimitive } from 'radix-ui';
import type * as React from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/*
 * A toolbar on Radix's toolbar primitive: one tab stop, with the arrow
 * keys moving between its controls (mirrored in a right-to-left page) and
 * Home and End reaching its ends. Docked, it sits on the sunk ground over a
 * hairline; its buttons are ghosts until hovered, and a pressed tool keeps
 * a frame in the strong rule.
 */
function Toolbar({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Root>): React.JSX.Element {
  return (
    <ToolbarPrimitive.Root
      data-slot='toolbar'
      className={cn(
        'flex min-h-[46px] items-center gap-1 border-b border-rule bg-ground-sunk px-2.5 text-ui text-ink',
        'data-[orientation=vertical]:min-h-0 data-[orientation=vertical]:w-[52px] data-[orientation=vertical]:flex-col data-[orientation=vertical]:border-b-0 data-[orientation=vertical]:border-e data-[orientation=vertical]:px-0 data-[orientation=vertical]:py-2',
        className
      )}
      {...props}
    />
  );
}

/** A button in the toolbar. Give an icon-only button an `aria-label`. */
function ToolbarButton({
  className,
  size = 'sm',
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Button> & {
  size?: 'sm' | 'icon';
}): React.JSX.Element {
  return (
    <ToolbarPrimitive.Button
      data-slot='toolbar-button'
      className={cn(
        buttonVariants({ variant: 'ghost', size }),
        size === 'sm' && 'gap-1.5 px-2',
        className
      )}
      {...props}
    />
  );
}

/** A link in the toolbar, drawn as its buttons are. */
function ToolbarLink({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Link>): React.JSX.Element {
  return (
    <ToolbarPrimitive.Link
      data-slot='toolbar-link'
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'sm' }),
        'gap-1.5 px-2',
        className
      )}
      {...props}
    />
  );
}

/** Tools of which one, or several, are on. */
function ToolbarToggleGroup({
  className,
  ...props
}: React.ComponentProps<
  typeof ToolbarPrimitive.ToggleGroup
>): React.JSX.Element {
  return (
    <ToolbarPrimitive.ToggleGroup
      data-slot='toolbar-toggle-group'
      className={cn(
        'flex items-center gap-1 in-data-[orientation=vertical]:flex-col',
        className
      )}
      {...props}
    />
  );
}

/** One tool. On, it keeps a frame in the strong rule on the raised ground. */
function ToolbarToggleItem({
  className,
  ...props
}: React.ComponentProps<
  typeof ToolbarPrimitive.ToggleItem
>): React.JSX.Element {
  return (
    <ToolbarPrimitive.ToggleItem
      data-slot='toolbar-toggle-item'
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'icon' }),
        'data-[state=on]:border-rule-strong data-[state=on]:bg-ground-raised data-[state=on]:text-ink',
        className
      )}
      {...props}
    />
  );
}

/** A hairline between groups of tools. */
function ToolbarSeparator({
  className,
  ...props
}: React.ComponentProps<typeof ToolbarPrimitive.Separator>): React.JSX.Element {
  return (
    <ToolbarPrimitive.Separator
      data-slot='toolbar-separator'
      className={cn(
        'mx-1.5 h-[22px] w-(--lw-stroke-hair) shrink-0 bg-rule',
        'data-[orientation=horizontal]:mx-0 data-[orientation=horizontal]:my-1.5 data-[orientation=horizontal]:h-(--lw-stroke-hair) data-[orientation=horizontal]:w-6',
        className
      )}
      {...props}
    />
  );
}

export {
  Toolbar,
  ToolbarButton,
  ToolbarLink,
  ToolbarSeparator,
  ToolbarToggleGroup,
  ToolbarToggleItem,
};
