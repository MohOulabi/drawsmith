import { cva } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** The kinds of alert. */
export interface AlertVariantProps {
  /** `note`: a note to the reader, framed in ink at the line weight.
   *  `query`: something to fix, framed in ink at the hand's weight on the
   *  sunk ground. Both are ink: red belongs to the hand, so a problem is
   *  told by its frame, its diamond and its words. */
  variant?: 'note' | 'query' | null;
}

const alertVariants: (props?: AlertVariantProps) => string = cva(
  [
    'relative grid w-full gap-x-3 gap-y-1 rounded-soft border-ink px-4 py-3 text-start text-ui leading-normal text-ink',
    'has-[>svg]:grid-cols-[20px_minmax(0,1fr)] *:[svg]:row-span-2 *:[svg]:mt-px',
  ],
  {
    variants: {
      variant: {
        note: 'edge-line bg-ground-raised',
        query: 'edge-hand bg-ground-sunk',
      },
    },
    defaultVariants: { variant: 'note' },
  }
);

/** A note to the reader, or something to fix. Put an icon first: `NoteIcon`
 *  for a note, `QueryIcon` for something to fix. */
function Alert({
  className,
  variant = 'note',
  ...props
}: React.ComponentProps<'div'> & AlertVariantProps): React.JSX.Element {
  return (
    <div
      data-slot='alert'
      data-variant={variant}
      role={variant === 'query' ? 'alert' : 'note'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

/** What it is about, in a line. */
function AlertTitle({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot='alert-title'
      className={cn('font-semibold', className)}
      {...props}
    />
  );
}

/** What happened, then what to do. */
function AlertDescription({
  className,
  ...props
}: React.ComponentProps<'div'>): React.JSX.Element {
  return (
    <div
      data-slot='alert-description'
      className={cn(
        'text-pretty text-ink [&_a]:underline [&_a]:decoration-rule-strong [&_a]:underline-offset-[0.24em] [&_a]:hover:text-hand-ink [&_a]:hover:decoration-hand [&_p+p]:mt-2',
        className
      )}
      {...props}
    />
  );
}

export { Alert, AlertDescription, AlertTitle, alertVariants };
