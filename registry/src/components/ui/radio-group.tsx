'use client';

import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Choices of which exactly one is chosen. Arrow keys move the choice,
 *  mirrored in a right-to-left page. */
function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>): React.JSX.Element {
  return (
    <RadioGroupPrimitive.Root
      data-slot='radio-group'
      className={cn('grid gap-2.5', className)}
      {...props}
    />
  );
}

/*
 * One choice: a circle, since a radio is plainly round, framed at the line
 * weight in the strong rule; chosen, the frame turns to ink and an ink dot
 * fills it. The hand arrives on hover.
 */
function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>): React.JSX.Element {
  return (
    <RadioGroupPrimitive.Item
      data-slot='radio-group-item'
      className={cn(
        'peer relative flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full edge-line border-rule-strong bg-ground-raised',
        'transition-[border-color] duration-(--lw-duration-state) ease-calm',
        'outline-none focus-visible:focus-ring',
        'hover:border-hand',
        'data-[state=checked]:border-ink data-[state=checked]:hover:border-hand',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-ground-sunk',
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot='radio-group-indicator'
        className='block size-2 rounded-full bg-ink'
      />
    </RadioGroupPrimitive.Item>
  );
}

export { RadioGroup, RadioGroupItem };
