'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { DiagramEditor } from './ready-made-editor/app/editor/diagram-editor';
import doc from './ready-made-editor/lib/order-flow.json';
import { SavesLine } from './saves-line';

const initialDoc = coerceDoc(doc).doc;

/** The ready-made editor guide's example, with its saves answered in the
 *  page. The box is held under the width at which the editor docks its
 *  side columns, so in the docs column its bar fits and the lists and the
 *  inspector open over the canvas. That layout hides the bar's Saved, so
 *  the line under it says when a save went. */
export function ReadyMadeEditorLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <DiagramEditor initialDoc={initialDoc} />
      <SavesLine />
    </div>
  );
}
