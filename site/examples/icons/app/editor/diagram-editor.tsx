'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import { icons } from '../icons'; // [!mark import]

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
        icons={icons} // [!mark editor] [!note The picker offers each set under its label, and Custom for an SVG a person brings.]
        fileName='Order flow'
        fileState={state}
        exporters={defaults => [...defaults, pngExporter()]}
        pressToPan
      />
    </div>
  );
}
