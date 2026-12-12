'use client';

import { Menu, MenuItem, useMenuStore } from '@ariakit/react';
import type { RefObject } from 'react';
import { useNodeMenu } from './editor-parts';

export function NodeMenu({
  labelField,
}: {
  labelField: RefObject<HTMLInputElement | null>;
}) {
  const menu = useNodeMenu(labelField);
  // [!mark store:6] [!note Open while the canvas asks for a menu. Escape, a press outside or a row closes it.]
  const store = useMenuStore({
    open: menu.at !== null,
    setOpen: open => {
      if (!open) menu.close();
    },
  });
  const first = menu.actions.findIndex(action => action.enabled);
  return (
    // [!mark menu:12]
    <Menu
      store={store}
      aria-label='The selection'
      className='kit-menu'
      modal // [!note Focus stays in the menu while it is open, and the first row can take it.]
      portal={false} // [!note Drawn inside the root, so the root's stylesheet reaches it.]
      // [!note A rectangle of no size where the pointer was. No button is needed.]
      getAnchorRect={() => menu.at}
      autoFocusOnHide={() => {
        menu.returnFocus(); // [!note Ariakit would put focus back where it was before. The canvas, or the label field, takes it.]
        return false;
      }}
    >
      {/* [!mark items:11] */}
      {menu.actions.map((action, i) => (
        <MenuItem
          key={action.id}
          className='kit-menu-item'
          disabled={!action.enabled}
          autoFocus={i === first} // [!note Opened by a pointer, the first row that can run takes focus.]
          onClick={action.run}
        >
          {action.label}
        </MenuItem>
      ))}
    </Menu>
  );
}
