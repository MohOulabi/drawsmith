'use client';

import { useCommand, useHistory, usePlace } from '@drawsmith/react/edit';

export function Toolbar() {
  const place = usePlace();
  const { undo, redo, canUndo, canRedo } = useHistory();
  // [!mark commands:2] [!note A command by name. It knows when it can run, so the button turns off by itself.]
  const remove = useCommand('deleteElements');
  const connect = useCommand('connectSelected');
  return (
    <div className='mb-2 flex flex-wrap gap-2'>
      {/* [!mark add:6] */}
      <button
        type='button'
        onClick={() => place.add({ label: 'New stage' }, { field: true })} // [!note The new stage opens with its text field, so typing names it.]
      >
        Add
      </button>
      {/* [!mark history:6] */}
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      {/* [!mark buttons:15] */}
      <button
        type='button'
        onClick={() => remove.run()}
        disabled={!remove.enabled}
        title={remove.shortcut?.label} // [!note The key that runs the same command, such as Delete, for a tooltip.]
      >
        Delete
      </button>
      <button
        type='button'
        onClick={() => connect.run()}
        disabled={!connect.enabled} // [!note On only while exactly two stages are selected.]
      >
        Connect
      </button>
    </div>
  );
}
