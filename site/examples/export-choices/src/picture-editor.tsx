'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { ExportPanel } from './export-panel';

export function PictureEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  return (
    <EditorRoot defaultDoc={initialDoc}>
      <Canvas style={{ height: 360 }} colors='system' pressToPan />
      {/* [!mark panel] [!note Inside EditorRoot, since it reads the editor's picture and selection.] */}
      <ExportPanel />
    </EditorRoot>
  );
}
