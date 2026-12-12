'use client';

import './page-answers-saves';
import App from './editor-own-export/src/App';

/** The ready-made editor with an export panel of the page's own, in a box
 *  narrower than the width at which it docks its side columns. */
export function EditorOwnExportLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
    </div>
  );
}
