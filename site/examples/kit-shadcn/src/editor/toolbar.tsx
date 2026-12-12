'use client';

import { Toolbar as ToolbarPrimitive } from '@base-ui/react/toolbar';
import { Button } from '../components/ui/button';
import { useToolbarActions } from './editor-parts';

export function Toolbar() {
  const actions = useToolbarActions();
  return (
    // [!mark toolbar:16] [!note shadcn has no toolbar, so this is Base UI's own. Tab reaches it once, the arrow keys move along it.]
    <ToolbarPrimitive.Root
      aria-label='Diagram'
      className='flex flex-wrap gap-1'
    >
      {actions.map(action => (
        <ToolbarPrimitive.Button
          key={action.id}
          render={<Button variant='outline' size='sm' />} // [!note render draws shadcn's Button and keeps Base UI's keys.]
          disabled={!action.enabled}
          title={action.keys}
          onClick={action.run}
        >
          {action.label}
        </ToolbarPrimitive.Button>
      ))}
    </ToolbarPrimitive.Root>
  );
}
