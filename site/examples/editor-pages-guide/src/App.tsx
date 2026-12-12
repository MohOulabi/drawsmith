'use client';

import { coerceFile, type DiagramFile } from '@drawsmith/core/file';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import orderPages from './order-pages.json';

// [!mark open:2] [!note The file the editor opens with, two pages, read once when the app loads.]
const ORDER_PAGES = coerceFile(orderPages).file;

export default function App({ file = ORDER_PAGES }: { file?: DiagramFile }) {
  const [state, setState] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // [!mark save:15]
  function save(changed: DiagramFile) {
    setState('Saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(changed),
        });
        setState(response.ok ? 'Saved' : 'Not saved');
      } catch {
        setState('Not saved');
      }
    }, 500);
  }

  return (
    <div style={{ height: 740 }}>
      <Editor
        // [!mark file:2] [!note A file in place of a document turns the pages on.]
        defaultFile={file}
        onFileChange={save} // [!note Called once at the end of each step, with every page.]
        fileName='Order flow'
        fileState={state}
        pressToPan
      />
    </div>
  );
}
