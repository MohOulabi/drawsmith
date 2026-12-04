'use client';

import {
  Canvas,
  EditorRoot,
  type KeyBinding,
  useKeyAction,
} from '@drawsmith/react/edit';
import { useState } from 'react';
import doc from './checkout.drawsmith.json';

// Keys of your own, after the defaults: a later binding for the same
// chord wins. Alt+P names an action the page answers, and Mod+E runs a
// built-in command with its arguments.
function bindings(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return [
    ...defaults,
    { keys: 'Alt+P', action: { type: 'host', name: 'say-hello' } },
    { keys: 'Mod+E', command: 'align', args: { edge: 'center' } },
  ];
}

function Hello({ onSay }: { onSay: (words: string) => void }) {
  useKeyAction('say-hello', () => onSay('Alt+P was pressed on the canvas.'));
  return null;
}

export function OwnShortcuts() {
  const [said, say] = useState('Click the canvas, then press Alt+P.');
  return (
    <EditorRoot defaultDoc={doc} bindings={bindings}>
      <Hello onSay={say} />
      <p role='status' className='self-center text-sm tabular-nums'>
        {said}
      </p>
      <Canvas style={{ height: 300 }} pressToPan />
    </EditorRoot>
  );
}
