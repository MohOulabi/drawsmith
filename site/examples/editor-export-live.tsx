'use client';

import './page-answers-saves';
import App from './editor-export-guide/src/App';

/** The ready-made editor with more export formats, with its saves answered
 *  in the page, in a box narrower than the width at which it docks its
 *  side columns, so its bar fits the docs column. */
export function EditorExportLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
    </div>
  );
}
