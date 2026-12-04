'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
// [!mark import:4]
import { DEFAULT_TEMPLATES_AR } from '@/components/lineweight/editor/default-templates';
import { Editor } from '@/components/lineweight/editor/editor';
import { EDITOR_AR } from '@/components/lineweight/editor/engine-labels-ar';
import { EDITOR_LABELS_AR } from '@/components/lineweight/editor/labels-ar';

// [!mark words:5] [!note The bar shows these words as they are, so they are in Arabic too.]
const STATE = {
  saving: 'جارٍ الحفظ',
  saved: 'تم الحفظ',
  failed: 'لم يُحفظ',
};

export function DiagramEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  const [state, setState] = useState(STATE.saved);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(doc: DiagramDoc) {
    setState(STATE.saving);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(doc),
        });
        setState(response.ok ? STATE.saved : STATE.failed);
      } catch {
        setState(STATE.failed);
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
        // [!mark editor:4]
        dir='rtl' // [!note Columns, menus and arrow keys follow it.]
        labels={EDITOR_AR} // [!note The engine's words: what the canvas announces and the names of commands.]
        editorLabels={EDITOR_LABELS_AR} // [!note The interface's words: buttons, panels and dialogs.]
        templates={DEFAULT_TEMPLATES_AR}
        fileName='مسار الطلب'
        fileState={state}
        exporters={defaults => [...defaults, pngExporter()]}
        pressToPan
      />
    </div>
  );
}
