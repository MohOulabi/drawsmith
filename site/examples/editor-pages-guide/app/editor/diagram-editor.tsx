'use client';

import type { DiagramFile } from '@drawsmith/core/file';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';

export function DiagramEditor({ initialFile }: { initialFile: DiagramFile }) {
  const [state, setState] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // [!mark save:15]
  function save(file: DiagramFile) {
    setState('Saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(file),
        });
        setState(response.ok ? 'Saved' : 'Not saved');
      } catch {
        setState('Not saved');
      }
    }, 500);
  }

  return (
    <div style={{ height: 700 }}>
      <Editor
        // [!mark file:2] [!note A file in place of a document turns the pages on.]
        defaultFile={initialFile}
        onFileChange={save} // [!note Called once at the end of each step, with every page.]
        fileName='Order flow'
        fileState={state}
        pressToPan
      />
    </div>
  );
}
