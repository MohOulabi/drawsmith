'use client'; // [!note Next.js and other server component setups need this line. Vite ignores it.]

import type { DiagramDoc } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useHistory,
  usePlace,
} from '@drawsmith/react/edit';
import { useRef, useState } from 'react';
import { DownloadButtons } from './download-buttons'; // [!mark import] [!code ++]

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
      {/* [!mark buttons] [!code ++] [!note Inside EditorRoot, as every part that reads the editor must be.] */}
      <DownloadButtons />
      <span>{saved}</span>
    </div>
  );
}

export function OrderEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  const [saved, setSaved] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(doc: DiagramDoc) {
    setSaved('Saving');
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
    }, 500);
  }

  return (
    <EditorRoot
      defaultDoc={initialDoc}
      onChange={(doc, { source }) => {
        if (source !== 'layout') save(doc);
      }}
    >
      <Toolbar saved={saved} />
      <Canvas style={{ height: 480 }} colors='system' pressToPan />
    </EditorRoot>
  );
}
