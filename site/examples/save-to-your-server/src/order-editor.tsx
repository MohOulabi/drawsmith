'use client'; // [!note Next.js and other server component setups need this line. Vite ignores it.]

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';
import { useRef, useState } from 'react';

function Toolbar({ saved }: { saved: string }) {
  const place = usePlace();
  const { undo, redo, canUndo, canRedo } = useHistory();
  return (
    <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
      <button type='button' onClick={() => place.add({ label: 'New stage' })}>
        Add
      </button>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      {/* [!mark word] */}
      <span>{saved}</span>
    </div>
  );
}

export function OrderEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  const [saved, setSaved] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // [!mark save:16]
  function save(doc: DiagramDoc) {
    setSaved('Saving');
    // [!note A newer change cancels the save still waiting, so only the last one is sent.]
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(doc),
        });
        setSaved(response.ok ? 'Saved' : 'Not saved');
      } catch {
        setSaved('Not saved');
      }
    }, 500); // [!note Half a second after the last change, so a burst of edits is one request.]
  }

  return (
    // [!mark editor:13]
    <EditorRoot
      defaultDoc={initialDoc}
      onChange={(doc, { source }) => {
        // [!note The editor placing a diagram that has no places yet is not an edit, so it is not saved.]
        if (source !== 'layout') save(doc);
      }}
    >
      <Toolbar saved={saved} />
      <Canvas
        style={{ height: 480 }}
        colors='system'
        pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas, so the page still scrolls.]
      />
    </EditorRoot>
  );
}
