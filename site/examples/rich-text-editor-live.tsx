'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { DiagramEditor } from './rich-text-editor/app/editor/diagram-editor';
import doc from './rich-text-editor/lib/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The ready-made editor with its text bar, with its saves answered in the
 *  page, in a box narrower than the width at which it docks its side
 *  columns, so its bar fits the docs column. */
export function RichTextEditorLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <DiagramEditor initialDoc={initialDoc} />
    </div>
  );
}
