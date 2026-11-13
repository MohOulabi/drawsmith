import type * as React from 'react';
import { cn } from '@/lib/utils';

/*
 * A table as on a drawing's schedule: square cornered, rows parted by
 * hairlines, the head ruled off in ink at the line weight and set small and
 * soft. No zebra stripes and no hover fill; a selected row is washed in
 * the hand's colour.
 */
function Table({
  className,
  ...props
}: React.ComponentProps<'table'>): React.JSX.Element {
  return (
    <div
      data-slot='table-container'
      className='relative w-full overflow-x-auto'
    >
      <table
        data-slot='table'
        className={cn(
          'w-full caption-bottom border-collapse text-ui leading-[1.45]',
          className
        )}
        {...props}
      />
    </div>
  );
}

/** The head rows. */
function TableHeader({
  className,
  ...props
}: React.ComponentProps<'thead'>): React.JSX.Element {
  return (
    <thead
      data-slot='table-header'
      className={cn(
        '[&_tr]:border-b-(length:--lw-stroke-line) [&_tr]:border-ink',
        className
      )}
      {...props}
    />
  );
}

/** The body rows. */
function TableBody({
  className,
  ...props
}: React.ComponentProps<'tbody'>): React.JSX.Element {
  return <tbody data-slot='table-body' className={className} {...props} />;
}

/** Rows that sum up, ruled off above in ink. */
function TableFooter({
  className,
  ...props
}: React.ComponentProps<'tfoot'>): React.JSX.Element {
  return (
    <tfoot
      data-slot='table-footer'
      className={cn(
        'border-t-(length:--lw-stroke-line) border-ink font-semibold [&>tr]:last:border-b-0',
        className
      )}
      {...props}
    />
  );
}

/** One row. */
function TableRow({
  className,
  ...props
}: React.ComponentProps<'tr'>): React.JSX.Element {
  return (
    <tr
      data-slot='table-row'
      className={cn(
        'border-b border-rule data-[state=selected]:bg-hand-wash',
        className
      )}
      {...props}
    />
  );
}

/** A head cell. */
function TableHead({
  className,
  ...props
}: React.ComponentProps<'th'>): React.JSX.Element {
  return (
    <th
      data-slot='table-head'
      className={cn(
        'py-2 pe-3 text-start align-bottom text-meta font-semibold whitespace-nowrap text-ink-soft',
        className
      )}
      {...props}
    />
  );
}

/** A body cell. */
function TableCell({
  className,
  ...props
}: React.ComponentProps<'td'>): React.JSX.Element {
  return (
    <td
      data-slot='table-cell'
      className={cn(
        'py-[9px] pe-3 text-start align-top text-ink [&_code]:text-[12.5px]',
        className
      )}
      {...props}
    />
  );
}

/** A sentence about the table, under it. */
function TableCaption({
  className,
  ...props
}: React.ComponentProps<'caption'>): React.JSX.Element {
  return (
    <caption
      data-slot='table-caption'
      className={cn('mt-3 text-start text-meta text-ink-soft', className)}
      {...props}
    />
  );
}

export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
};
