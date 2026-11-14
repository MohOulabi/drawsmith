'use client';

import { pngExporter } from '@drawsmith/export/browser';
import { Editor } from '@/components/editor/editor';
import doc from './checkout.drawsmith.json';

// The editor's own exporters, and PNG beside them. Open Export in the bar:
// the preview is the file itself.
export function EditorPng() {
  return (
    <div style={{ height: 480 }}>
      <Editor
        defaultDoc={doc}
        minimap={false}
        exporters={defaults => [...defaults, pngExporter()]}
      />
    </div>
  );
}
