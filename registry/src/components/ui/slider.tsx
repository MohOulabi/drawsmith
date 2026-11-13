'use client';

import { Slider as SliderPrimitive } from 'radix-ui';
import * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * A slider: a pill track in the rule with the chosen part in ink, and a
 * square thumb framed in ink at the line weight that the hand takes on
 * hover. It runs from the start of the line, so it fills from the right in
 * a right-to-left page, and the arrow keys follow.
 */
function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  thumbLabels,
  thumbProps,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  /** A name for each thumb, read out as it takes focus. */
  thumbLabels?: string[];
  /** Anything else every thumb should carry, such as `aria-valuetext`. */
  thumbProps?: Omit<
    React.ComponentProps<typeof SliderPrimitive.Thumb>,
    'className' | 'children'
  >;
}): React.JSX.Element {
  const values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  );

  return (
    <SliderPrimitive.Root
      data-slot='slider'
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        'relative flex w-full touch-none items-center py-2 select-none',
        'data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col data-[orientation=vertical]:px-2',
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot='slider-track'
        className='relative grow overflow-hidden rounded-full bg-rule data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1'
      >
        <SliderPrimitive.Range
          data-slot='slider-range'
          className='absolute bg-ink data-[disabled]:bg-rule-strong data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full'
        />
      </SliderPrimitive.Track>
      {values.map((_, index) => (
        <SliderPrimitive.Thumb
          data-slot='slider-thumb'
          // Thumbs have no identity of their own: they are the n-th value.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={index}
          aria-label={thumbLabels?.[index]}
          {...thumbProps}
          className={cn(
            'block size-3.5 shrink-0 cursor-grab rounded-soft edge-line border-ink bg-ground-raised',
            'transition-[border-color,background-color] duration-(--lw-duration-state) ease-calm',
            'outline-none focus-visible:focus-ring',
            'hover:border-hand active:cursor-grabbing active:border-hand active:bg-hand-wash',
            'data-[disabled]:cursor-not-allowed data-[disabled]:border-rule-strong data-[disabled]:bg-ground-sunk'
          )}
        />
      ))}
    </SliderPrimitive.Root>
  );
}

export { Slider };
