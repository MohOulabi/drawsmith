'use client';

import { ContextMenu as ContextMenuPrimitive } from 'radix-ui';
import type * as React from 'react';
import { CheckIcon } from '@/components/icons/check';
import { ChevronIcon } from '@/components/icons/chevron';
import {
  MENU_INDICATOR,
  MENU_ITEM,
  MENU_LABEL,
  MENU_PANEL,
  MENU_SEPARATOR,
  MENU_SHORTCUT,
} from '@/components/ui/menu-styles';
import { usePortalContainer } from '@/components/ui/portal-container';
import { cn } from '@/lib/utils';

/** A menu that opens where the pointer asks for it, or from the keyboard
 *  with Shift+F10 or the context menu key on a focused trigger. */
function ContextMenu(
  props: React.ComponentProps<typeof ContextMenuPrimitive.Root>
): React.JSX.Element {
  return <ContextMenuPrimitive.Root data-slot='context-menu' {...props} />;
}

/** Puts the menu elsewhere in the document. */
function ContextMenuPortal(
  props: React.ComponentProps<typeof ContextMenuPrimitive.Portal>
): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Portal data-slot='context-menu-portal' {...props} />
  );
}

/** Where the menu is asked for: a right click, a long press, or Shift+F10
 *  and the context menu key while it has focus. Give it `tabIndex={0}`
 *  when it is not focusable already. */
function ContextMenuTrigger({
  onKeyDown,
  ...props
}: React.ComponentProps<
  typeof ContextMenuPrimitive.Trigger
>): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Trigger
      data-slot='context-menu-trigger'
      onKeyDown={event => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;
        const asked =
          event.key === 'ContextMenu' ||
          (event.key === 'F10' && event.shiftKey);
        if (!asked) return;
        // The menu opens where a pointer would have asked for it: just
        // inside the trigger's starting corner, which is its right edge in
        // a right-to-left page.
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const inset = Math.min(16, box.width / 2);
        event.currentTarget.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rtl ? box.right - inset : box.left + inset,
            clientY: box.top + Math.min(16, box.height / 2),
          })
        );
      }}
      {...props}
    />
  );
}

/** The panel of rows, opened at the pointer. */
function ContextMenuContent({
  className,
  ...props
}: React.ComponentProps<
  typeof ContextMenuPrimitive.Content
>): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Portal container={usePortalContainer()}>
      <ContextMenuPrimitive.Content
        data-slot='context-menu-content'
        className={cn(
          MENU_PANEL,
          'max-h-(--radix-context-menu-content-available-height) origin-(--radix-context-menu-content-transform-origin)',
          className
        )}
        {...props}
      />
    </ContextMenuPrimitive.Portal>
  );
}

/** Rows that belong together. */
function ContextMenuGroup(
  props: React.ComponentProps<typeof ContextMenuPrimitive.Group>
): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Group data-slot='context-menu-group' {...props} />
  );
}

/** One row. `inset` lines it up with rows that carry an indicator. */
function ContextMenuItem({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Item> & {
  inset?: boolean;
}): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Item
      data-slot='context-menu-item'
      data-inset={inset || undefined}
      className={cn(MENU_ITEM, className)}
      {...props}
    />
  );
}

/** A row that is on or off, with a check at its start when on. */
function ContextMenuCheckboxItem({
  className,
  children,
  checked,
  ...props
}: React.ComponentProps<
  typeof ContextMenuPrimitive.CheckboxItem
>): React.JSX.Element {
  return (
    <ContextMenuPrimitive.CheckboxItem
      data-slot='context-menu-checkbox-item'
      data-inset
      className={cn(MENU_ITEM, className)}
      checked={checked}
      {...props}
    >
      <span className={MENU_INDICATOR}>
        <ContextMenuPrimitive.ItemIndicator>
          <CheckIcon size={16} className='text-ink' />
        </ContextMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </ContextMenuPrimitive.CheckboxItem>
  );
}

/** Rows of which exactly one is chosen. */
function ContextMenuRadioGroup(
  props: React.ComponentProps<typeof ContextMenuPrimitive.RadioGroup>
): React.JSX.Element {
  return (
    <ContextMenuPrimitive.RadioGroup
      data-slot='context-menu-radio-group'
      {...props}
    />
  );
}

/** One choice of a radio group, with a dot at its start when chosen. */
function ContextMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<
  typeof ContextMenuPrimitive.RadioItem
>): React.JSX.Element {
  return (
    <ContextMenuPrimitive.RadioItem
      data-slot='context-menu-radio-item'
      data-inset
      className={cn(MENU_ITEM, className)}
      {...props}
    >
      <span className={MENU_INDICATOR}>
        <ContextMenuPrimitive.ItemIndicator>
          <span className='block size-1.5 rounded-full bg-ink' />
        </ContextMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </ContextMenuPrimitive.RadioItem>
  );
}

/** A small heading over a group of rows. */
function ContextMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.Label> & {
  inset?: boolean;
}): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Label
      data-slot='context-menu-label'
      data-inset={inset || undefined}
      className={cn(MENU_LABEL, className)}
      {...props}
    />
  );
}

/** A hairline between groups of rows. */
function ContextMenuSeparator({
  className,
  ...props
}: React.ComponentProps<
  typeof ContextMenuPrimitive.Separator
>): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Separator
      data-slot='context-menu-separator'
      className={cn(MENU_SEPARATOR, className)}
      {...props}
    />
  );
}

/** The keys that run a row, at its end. */
function ContextMenuShortcut({
  className,
  ...props
}: React.ComponentProps<'kbd'>): React.JSX.Element {
  return (
    <kbd
      data-slot='context-menu-shortcut'
      dir='ltr'
      className={cn(MENU_SHORTCUT, className)}
      {...props}
    />
  );
}

/** A row that opens a menu of its own. */
function ContextMenuSub(
  props: React.ComponentProps<typeof ContextMenuPrimitive.Sub>
): React.JSX.Element {
  return <ContextMenuPrimitive.Sub data-slot='context-menu-sub' {...props} />;
}

/** The row that opens a submenu, with a chevron pointing where it opens. */
function ContextMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof ContextMenuPrimitive.SubTrigger> & {
  inset?: boolean;
}): React.JSX.Element {
  return (
    <ContextMenuPrimitive.SubTrigger
      data-slot='context-menu-sub-trigger'
      data-inset={inset || undefined}
      className={cn(MENU_ITEM, className)}
      {...props}
    >
      {children}
      <ChevronIcon size={14} className='ms-auto text-ink-soft' />
    </ContextMenuPrimitive.SubTrigger>
  );
}

/** The submenu's panel. */
function ContextMenuSubContent({
  className,
  ...props
}: React.ComponentProps<
  typeof ContextMenuPrimitive.SubContent
>): React.JSX.Element {
  return (
    <ContextMenuPrimitive.Portal container={usePortalContainer()}>
      <ContextMenuPrimitive.SubContent
        data-slot='context-menu-sub-content'
        className={cn(
          MENU_PANEL,
          'min-w-40 origin-(--radix-context-menu-content-transform-origin)',
          className
        )}
        {...props}
      />
    </ContextMenuPrimitive.Portal>
  );
}

export {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuPortal,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
};
