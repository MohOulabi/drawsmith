'use client';

import { Command as CommandPrimitive } from 'cmdk';
import type * as React from 'react';
import { SearchIcon } from '@/components/icons/search';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** A searchable list of commands: a field over groups of rows. */
function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>): React.JSX.Element {
  return (
    <CommandPrimitive
      data-slot='command'
      className={cn(
        'flex size-full flex-col overflow-hidden bg-ground-float text-ui text-ink',
        className
      )}
      {...props}
    />
  );
}

/** The command palette: a `Command` in a dialog near the top of the page,
 *  framed in ink. Its title and description are read out, not shown; its
 *  children are the parts of a `Command`, which `commandProps` configures. */
function CommandDialog({
  title = 'Commands',
  description = 'Search for a command to run.',
  children,
  className,
  commandProps,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof Dialog> & {
  title?: string;
  description?: string;
  className?: string;
  /** Called as the dialog gives focus back on closing. */
  onCloseAutoFocus?: React.ComponentProps<
    typeof DialogContent
  >['onCloseAutoFocus'];
  commandProps?: Omit<
    React.ComponentProps<typeof CommandPrimitive>,
    'children'
  >;
}): React.JSX.Element {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          'top-[12vh] bottom-auto mb-0 max-w-[460px] gap-0 overflow-hidden p-0',
          className
        )}
        showCloseButton={false}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogTitle className='sr-only'>{title}</DialogTitle>
        <DialogDescription className='sr-only'>{description}</DialogDescription>
        <Command label={title} {...commandProps}>
          {children}
        </Command>
      </DialogContent>
    </Dialog>
  );
}

/** The search field, with the search icon at its start and anything given
 *  as `end` (an `Esc` key, say) at its end. While it has focus the rule
 *  under it is drawn in the hand at the hand's weight. */
function CommandInput({
  className,
  end,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input> & {
  end?: React.ReactNode;
}): React.JSX.Element {
  return (
    <div
      data-slot='command-input-wrapper'
      className='flex h-[46px] items-center gap-2.5 border-b border-rule px-3.5 has-[[data-slot=command-input]:focus-visible]:border-hand has-[[data-slot=command-input]:focus-visible]:shadow-[inset_0_-1px_0_var(--lw-hand)]'
    >
      <SearchIcon size={18} className='text-ink-soft' />
      <CommandPrimitive.Input
        data-slot='command-input'
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent text-body font-medium text-ink outline-none placeholder:text-ink-soft disabled:cursor-not-allowed',
          className
        )}
        {...props}
      />
      {end}
    </div>
  );
}

/** The rows, scrolling when there are many. */
function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>): React.JSX.Element {
  return (
    <CommandPrimitive.List
      data-slot='command-list'
      className={cn(
        'max-h-80 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none',
        className
      )}
      {...props}
    />
  );
}

/** What is shown when nothing matches. */
function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>): React.JSX.Element {
  return (
    <CommandPrimitive.Empty
      data-slot='command-empty'
      className={cn('px-3.5 py-6 text-ui text-ink-soft', className)}
      {...props}
    />
  );
}

/** Rows under a small heading; groups are parted by hairlines. */
function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>): React.JSX.Element {
  return (
    <CommandPrimitive.Group
      data-slot='command-group'
      className={cn(
        'px-1 py-1.5 [&+&]:border-t [&+&]:border-rule',
        '**:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:py-1 **:[[cmdk-group-heading]]:text-meta **:[[cmdk-group-heading]]:text-ink-soft',
        className
      )}
      {...props}
    />
  );
}

/** A hairline between groups that are not already parted. */
function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>): React.JSX.Element {
  return (
    <CommandPrimitive.Separator
      data-slot='command-separator'
      className={cn('h-(--lw-stroke-hair) bg-rule', className)}
      {...props}
    />
  );
}

/** One command. The row the keys are on is washed in the hand's colour
 *  and its icon turns to the hand. */
function CommandItem({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>): React.JSX.Element {
  return (
    <CommandPrimitive.Item
      data-slot='command-item'
      className={cn(
        'group/command-item relative flex h-[34px] cursor-default items-center gap-2 rounded-soft px-2.5 text-ui text-ink outline-none select-none',
        'data-[selected=true]:bg-hand-wash',
        'data-[disabled=true]:pointer-events-none data-[disabled=true]:text-rule-strong',
        "[&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-[18px] [&_svg]:text-ink-soft data-[selected=true]:[&_svg]:text-hand",
        className
      )}
      {...props}
    />
  );
}

/** The keys that run a command, at the end of its row. */
function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<'kbd'>): React.JSX.Element {
  return (
    <kbd
      data-slot='command-shortcut'
      dir='ltr'
      className={cn(
        'ml-auto pl-4 rtl:mr-auto rtl:ml-0 rtl:pr-4 rtl:pl-0 font-sans text-meta text-ink-soft [unicode-bidi:isolate]',
        className
      )}
      {...props}
    />
  );
}

/**
 * A command's name with the letters that match the search underlined in
 * the hand's colour and set bold, rather than bolded on a grey ground. The
 * first match is marked, ignoring case.
 */
function CommandMatch({
  text,
  query,
}: {
  text: string;
  query: string;
}): React.JSX.Element {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <span>{text}</span>;
  return (
    <span>
      {text.slice(0, at)}
      <mark className='bg-transparent font-bold text-inherit underline decoration-hand decoration-2 underline-offset-[3px]'>
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </span>
  );
}

export {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
  CommandSeparator,
  CommandShortcut,
};
