'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { DiagramEditor } from './editor-panels-guide/app/editor/diagram-editor';
import doc from './ready-made-editor/lib/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The ready-made editor with panels of your own, with its saves answered
 *  in the page. The box is held under the width at which the editor docks
 *  its inspector, so in the docs column the canvas keeps its room and the
 *  inspector opens over it from the bar. */
export function EditorPanelsLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <DiagramEditor initialDoc={initialDoc} />
    </div>
  );
}
