'use client';

import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import orderFlow from './order-flow.json';

// [!mark open:2] [!note The diagram the editor opens with, read once when the app loads.]
const ORDER_FLOW = coerceDoc(orderFlow).doc;

export default function App({ doc = ORDER_FLOW }: { doc?: DiagramDoc }) {
  const [state, setState] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // [!mark save:16]
  function save(changed: DiagramDoc) {
    setState('Saving');
    // [!note A newer change cancels the save still waiting, so only the last one is sent.]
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
    }, 500); // [!note Half a second after the last change, so a burst of edits is one request.]
  }

  return (
    // [!mark editor:12]
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={doc}
        onChange={(changed, { source }) => {
          // [!note The editor placing a diagram that has no places yet is not an edit, so it is not saved.]
          if (source !== 'layout') save(changed);
        }}
        fileName='Order flow'
        fileState={state}
        exporters={defaults => [...defaults, pngExporter()]}
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas, so the page still scrolls.]
      />
    </div>
  );
}
