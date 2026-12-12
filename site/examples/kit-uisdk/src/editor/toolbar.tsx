'use client';

import { Toolbar as KitToolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import { useToolbarActions } from './editor-parts';

export function Toolbar() {
  const actions = useToolbarActions();
  return (
    // [!mark toolbar:13] [!note UI SDK's Toolbar: Tab reaches it once, the arrow keys move along it.]
    <KitToolbar aria-label='Diagram' className='kit-toolbar'>
      {actions.map(action => (
        <ToolbarButton
          key={action.id}
          className='kit-button'
          disabled={!action.enabled} // [!note Stays reachable by the arrow keys, with aria-disabled, and does nothing.]
          title={action.keys}
          onClick={action.run}
        >
          {action.label}
        </ToolbarButton>
      ))}
    </KitToolbar>
  );
}
