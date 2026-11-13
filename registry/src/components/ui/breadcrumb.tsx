import { Slot } from 'radix-ui';
import type * as React from 'react';
import { MoreIcon } from '@/components/icons/more';
import { cn } from '@/lib/utils';

/** Where a page sits, as a trail of links. */
function Breadcrumb({
  'aria-label': label = 'Breadcrumb',
  ...props
}: React.ComponentProps<'nav'>): React.JSX.Element {
  return <nav data-slot='breadcrumb' aria-label={label} {...props} />;
}

/** The trail. */
function BreadcrumbList({
  className,
  ...props
}: React.ComponentProps<'ol'>): React.JSX.Element {
  return (
    <ol
      data-slot='breadcrumb-list'
      className={cn(
        'flex flex-wrap items-center gap-1.5 text-ui break-words text-ink-soft',
        className
      )}
      {...props}
    />
  );
}

/** One step of the trail. */
function BreadcrumbItem({
  className,
  ...props
}: React.ComponentProps<'li'>): React.JSX.Element {
  return (
    <li
      data-slot='breadcrumb-item'
      className={cn('inline-flex items-center gap-1.5', className)}
      {...props}
    />
  );
}

/** A step that is a link: underlined in the strong rule, the hand's on
 *  hover, as every link is. */
function BreadcrumbLink({
  asChild,
  className,
  ...props
}: React.ComponentProps<'a'> & {
  asChild?: boolean;
}): React.JSX.Element {
  const Comp = asChild ? Slot.Root : 'a';

  return (
    <Comp
      data-slot='breadcrumb-link'
      className={cn(
        'rounded-soft text-ink underline decoration-rule-strong decoration-(length:--lw-stroke-hair) underline-offset-[0.24em]',
        'transition-[color,text-decoration-color] duration-(--lw-duration-state) ease-calm',
        'hover:text-hand-ink hover:decoration-hand',
        'outline-none focus-visible:focus-ring',
        className
      )}
      {...props}
    />
  );
}

/** The page this is. */
function BreadcrumbPage({
  className,
  ...props
}: React.ComponentProps<'span'>): React.JSX.Element {
  return (
    <span
      data-slot='breadcrumb-page'
      aria-current='page'
      className={cn('text-ink', className)}
      {...props}
    />
  );
}

/** A slash between steps, as a path is written: it needs no turning in a
 *  right-to-left page. */
function BreadcrumbSeparator({
  children,
  className,
  ...props
}: React.ComponentProps<'li'>): React.JSX.Element {
  return (
    <li
      data-slot='breadcrumb-separator'
      role='presentation'
      aria-hidden='true'
      className={cn('text-ink-soft', className)}
      {...props}
    >
      {children ?? '/'}
    </li>
  );
}

/** Steps left out of a long trail. */
function BreadcrumbEllipsis({
  className,
  label = 'More',
  ...props
}: React.ComponentProps<'span'> & {
  /** What is read out in its place. */
  label?: string;
}): React.JSX.Element {
  return (
    <span
      data-slot='breadcrumb-ellipsis'
      className={cn('flex size-5 items-center justify-center', className)}
      {...props}
    >
      <MoreIcon size={16} />
      <span className='sr-only'>{label}</span>
    </span>
  );
}

export {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
};
