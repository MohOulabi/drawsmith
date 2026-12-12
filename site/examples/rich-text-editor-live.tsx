'use client';

import './page-answers-saves';
import App from './rich-text-editor/src/App';

/** The ready-made editor with its text bar, with its saves answered in the
 *  page, in a box narrower than the width at which it docks its side
 *  columns, so its bar fits the docs column. */
export function RichTextEditorLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
    </div>
  );
}
