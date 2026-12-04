'use client';

import { pngExporter } from '@drawsmith/export/browser';
import { Editor } from '@/components/lineweight/editor/editor';
import doc from './checkout.drawsmith.json';

// The editor's own exporters, and PNG beside them. Open Export in the bar:
// the preview is the file itself.
export function EditorPng() {
  return (
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={doc}
        minimap={false}
        compact
        pressToPan
        exporters={defaults => [...defaults, pngExporter()]}
      />
    </div>
  );
}
