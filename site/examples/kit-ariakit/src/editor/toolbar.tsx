'use client';

import { Toolbar as KitToolbar, ToolbarItem } from '@ariakit/react';
import { useToolbarActions } from './editor-parts';

export function Toolbar() {
  const actions = useToolbarActions();
  return (
    // [!mark toolbar:13] [!note Ariakit's Toolbar: Tab reaches it once, the arrow keys move along it.]
    <KitToolbar aria-label='Diagram' className='kit-toolbar'>
      {actions.map(action => (
        <ToolbarItem
          key={action.id}
          className='kit-button'
          disabled={!action.enabled}
          title={action.keys}
          onClick={action.run}
        >
          {action.label}
        </ToolbarItem>
      ))}
    </KitToolbar>
  );
}
