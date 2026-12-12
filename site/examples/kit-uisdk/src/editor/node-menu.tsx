'use client';

import {
  createMenuController,
  Menu,
  MenuContent,
  MenuItem,
} from '@ui-sdk/react/menu';
import { type RefObject, useEffect, useState } from 'react';
import { useNodeMenu } from './editor-parts';

export function NodeMenu({
  labelField,
}: {
  labelField: RefObject<HTMLInputElement | null>;
}) {
  const menu = useNodeMenu(labelField);
  // [!mark open:5] [!note One controller for the menu, made once.]
  const [controller] = useState(() => createMenuController());
  const at = menu.at;
  useEffect(() => {
    // [!note Opens at the point the canvas gives, with focus on the first row. There is no trigger.]
    if (at) void controller.open({ anchor: at, focus: 'first' });
  }, [controller, at]);
  return (
    // [!mark menu:9]
    <Menu
      controller={controller}
      onOpenChange={open => {
        if (!open) menu.close(); // [!note Escape, a press outside or a row closed it. The canvas hears so.]
      }}
      onOpenChangeComplete={open => {
        if (!open) menu.returnFocus(); // [!note Once it is gone, the canvas or the label field takes focus.]
      }}
    >
      {/* [!mark items:16] */}
      <MenuContent
        aria-label='The selection'
        className='kit-menu'
        finalFocus='none' // [!note UI SDK would put focus back where it was. returnFocus does it instead.]
      >
        {menu.actions.map(action => (
          <MenuItem
            key={action.id}
            className='kit-menu-item'
            disabled={!action.enabled}
            onSelect={action.run}
          >
            {action.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
