'use client';

import { Select as SelectPrimitive } from 'radix-ui';
import type * as React from 'react';
import { CheckIcon } from '@/components/icons/check';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import { ChevronUpIcon } from '@/components/icons/chevron-up';
import {
  MENU_INDICATOR,
  MENU_ITEM,
  MENU_LABEL,
  MENU_PANEL,
  MENU_SEPARATOR,
} from '@/components/ui/menu-styles';
import { usePortalContainer } from '@/components/ui/portal-container';
import { cn } from '@/lib/utils';

/** One value chosen from a list that opens below a field. */
function Select(
  props: React.ComponentProps<typeof SelectPrimitive.Root>
): React.JSX.Element {
  return <SelectPrimitive.Root data-slot='select' {...props} />;
}

/** Choices that belong together. */
function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>): React.JSX.Element {
  return (
    <SelectPrimitive.Group
      data-slot='select-group'
      className={cn('scroll-my-1', className)}
      {...props}
    />
  );
}

/** The chosen value as the field shows it. */
function SelectValue(
  props: React.ComponentProps<typeof SelectPrimitive.Value>
): React.JSX.Element {
  return <SelectPrimitive.Value data-slot='select-value' {...props} />;
}

/** The field that opens the list: drawn as an input, with a chevron at its
 *  end. */
function SelectTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger>): React.JSX.Element {
  return (
    <SelectPrimitive.Trigger
      data-slot='select-trigger'
      className={cn(
        'flex h-8 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-soft border border-rule-strong bg-ground-raised ps-2 pe-1.5',
        'font-sans text-ui font-medium whitespace-nowrap text-ink select-none',
        'transition-[border-color,box-shadow] duration-(--lw-duration-state) ease-calm',
        'hover:border-ink-soft',
        'outline-none focus-visible:border-hand focus-visible:shadow-[0_0_0_1px_var(--lw-hand)] data-[state=open]:border-hand data-[state=open]:shadow-[0_0_0_1px_var(--lw-hand)]',
        'data-[placeholder]:font-normal data-[placeholder]:text-ink-soft',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-ground-sunk disabled:text-ink-soft',
        '*:data-[slot=select-value]:truncate',
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon size={16} className='text-ink-soft' />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

/** The list, a menu panel below the field and at least as wide. */
function SelectContent({
  className,
  children,
  position = 'popper',
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>): React.JSX.Element {
  return (
    <SelectPrimitive.Portal container={usePortalContainer()}>
      <SelectPrimitive.Content
        data-slot='select-content'
        className={cn(
          MENU_PANEL,
          'relative max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) origin-(--radix-select-content-transform-origin)',
          className
        )}
        position={position}
        sideOffset={sideOffset}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport data-slot='select-viewport'>
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

/** A small heading over a group of choices. */
function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>): React.JSX.Element {
  return (
    <SelectPrimitive.Label
      data-slot='select-label'
      className={cn(MENU_LABEL, 'ps-8', className)}
      {...props}
    />
  );
}

/** One choice, with a check at its start when it is the value. */
function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>): React.JSX.Element {
  return (
    <SelectPrimitive.Item
      data-slot='select-item'
      data-inset
      className={cn(MENU_ITEM, 'w-full', className)}
      {...props}
    >
      <span className={MENU_INDICATOR}>
        <SelectPrimitive.ItemIndicator>
          <CheckIcon size={16} className='text-ink' />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

/** A hairline between groups of choices. */
function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>): React.JSX.Element {
  return (
    <SelectPrimitive.Separator
      data-slot='select-separator'
      className={cn(MENU_SEPARATOR, 'pointer-events-none', className)}
      {...props}
    />
  );
}

/** Scrolls a long list up while the pointer rests on it. */
function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<
  typeof SelectPrimitive.ScrollUpButton
>): React.JSX.Element {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot='select-scroll-up-button'
      className={cn(
        'flex cursor-default items-center justify-center py-1 text-ink-soft',
        className
      )}
      {...props}
    >
      <ChevronUpIcon size={16} />
    </SelectPrimitive.ScrollUpButton>
  );
}

/** Scrolls a long list down while the pointer rests on it. */
function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<
  typeof SelectPrimitive.ScrollDownButton
>): React.JSX.Element {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot='select-scroll-down-button'
      className={cn(
        'flex cursor-default items-center justify-center py-1 text-ink-soft',
        className
      )}
      {...props}
    >
      <ChevronDownIcon size={16} />
    </SelectPrimitive.ScrollDownButton>
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
