'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { createTheme } from '@drawsmith/core/svg';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import { LINEWEIGHT_THEME } from '@/components/lineweight/lib/lineweight-theme';
import './brand.css'; // [!mark import] [!note Next.js takes a stylesheet imported from a component. It may also go in app/globals.css.]

// [!mark theme:7] [!note The canvas draws the selection and the snapping guides from the diagram's theme, so they take the brand colour here.]
const BRAND_THEME = createTheme(
  {
    light: { selection: '#2456d6', guide: '#2456d6' },
    dark: { selection: '#7ea2ff', guide: '#7ea2ff' },
  },
  LINEWEIGHT_THEME
);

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
        exporters={defaults => [...defaults, pngExporter()]}
        // [!mark class:2] [!note Your class beside the editor's own lineweight class, on its root.]
        className='brand-editor'
        theme={BRAND_THEME}
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
