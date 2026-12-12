'use client';

import type { RefObject } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { useNodeMenu } from './editor-parts';

export function NodeMenu({
  labelField,
}: {
  labelField: RefObject<HTMLInputElement | null>;
}) {
  const menu = useNodeMenu(labelField);
  return (
    // [!mark open:6] [!note Open while the canvas asks for a menu. Escape, a press outside or a row closes it.]
    <DropdownMenu
      open={menu.at !== null}
      onOpenChange={open => {
        if (!open) menu.close();
      }}
    >
      {/* [!mark anchor:13] [!note shadcn's menu is placed by its trigger, so an empty trigger stands where the pointer was.] */}
      <DropdownMenuTrigger
        nativeButton={false}
        tabIndex={-1}
        render={
          <span
            aria-hidden
            style={{
              position: 'fixed',
              left: menu.at?.x ?? 0,
              top: menu.at?.y ?? 0,
            }}
          />
        }
      />
      {/* [!mark focus:16] */}
      <DropdownMenuContent
        aria-label='The selection'
        className='kit-shadcn' // [!note The menu is drawn at the end of the page, outside the root, so it takes the class too.]
        onFocus={event => {
          // [!note Opened with no trigger pressed, Base UI focuses the menu itself. This passes focus on to the first row.]
          if (event.target !== event.currentTarget) return;
          const first = event.currentTarget.querySelector<HTMLElement>(
            '[role="menuitem"]:not([data-disabled])'
          );
          first?.focus();
        }}
        finalFocus={() => {
          menu.returnFocus(); // [!note Base UI would put focus on the empty trigger. The canvas, or the label field, takes it.]
          return false;
        }}
      >
        {/* [!mark items:9] */}
        {menu.actions.map(action => (
          <DropdownMenuItem
            key={action.id}
            disabled={!action.enabled}
            onClick={action.run}
          >
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
