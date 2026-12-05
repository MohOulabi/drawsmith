'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';

export function DiagramEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  const [state, setState] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(doc: DiagramDoc) {
    setState('Saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(doc),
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
        defaultDoc={initialDoc}
        onChange={(doc, { source }) => {
          if (source !== 'layout') save(doc);
        }}
        fileName='Order flow'
        fileState={state}
        // [!mark bar:1]
        textBar // [!note The bar of looks above a label while it is typed. Off unless you turn it on.]
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
