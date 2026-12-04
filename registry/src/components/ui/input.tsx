import type * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * A field: the raised ground in a hairline frame at the strong rule. Hover
 * darkens the frame; focus draws it in the hand at the hand's weight. A
 * field to fix (`aria-invalid`) is framed in ink at the hand's weight, and
 * says why in words beside it, never in a second colour. `data-edited`
 * sets a value a person changed in the hand's ink.
 */
function Input({
  className,
  type,
  ...props
}: React.ComponentProps<'input'>): React.JSX.Element {
  return (
    <input
      type={type}
      data-slot='input'
      className={cn(
        'h-8 w-full min-w-0 rounded-soft border border-rule-strong bg-ground-raised px-2',
        'font-text text-ui font-medium text-ink placeholder:font-normal placeholder:text-ink-soft',
        'transition-[border-color,box-shadow] duration-(--lw-duration-state) ease-calm',
        'hover:border-ink-soft',
        'outline-none focus-visible:border-hand focus-visible:shadow-[0_0_0_1px_var(--lw-hand)] focus:border-hand focus:shadow-[0_0_0_1px_var(--lw-hand)]',
        'aria-invalid:border-ink aria-invalid:shadow-[0_0_0_1px_var(--lw-ink)] aria-invalid:focus:border-hand aria-invalid:focus:shadow-[0_0_0_1px_var(--lw-hand)]',
        'data-[edited]:text-hand-ink',
        'disabled:cursor-not-allowed disabled:border-rule disabled:bg-ground-sunk disabled:text-ink-soft',
        'file:me-2 file:border-0 file:bg-transparent file:font-text file:text-ui file:font-medium file:text-ink',
        className
      )}
      {...props}
    />
  );
}

export { Input };
