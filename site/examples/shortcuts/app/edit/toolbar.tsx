'use client';

import { useCommand, useHistory, useKeyAction } from '@drawsmith/react/edit';
import { useState } from 'react';

export function Toolbar() {
  const { undo, redo, canUndo, canRedo } = useHistory();
  const duplicate = useCommand('duplicate');
  const [said, setSaid] = useState('');
  // [!mark action:3] [!note Runs while the canvas has focus. The browser's own Save dialog stays shut.]
  useKeyAction('save-now', () =>
    setSaid(`Saved at ${new Date().toLocaleTimeString()}`)
  );
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      {/* [!mark tooltip:9] */}
      <button
        type='button'
        onClick={() => duplicate.run()}
        disabled={!duplicate.enabled}
        title={`${duplicate.label} (${duplicate.shortcut?.label ?? 'no key'})`} // [!note The key from the keys in force, written as this computer shows it.]
        aria-keyshortcuts={duplicate.shortcut?.aria}
      >
        {duplicate.label}
      </button>
      <span role='status'>{said}</span>
    </div>
  );
}
