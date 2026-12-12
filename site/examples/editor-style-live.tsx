'use client';

import './page-answers-saves';
import './editor-style-guide/src/brand.css';
import App from './editor-style-guide/src/App';

/** The ready-made editor in a brand colour, with its saves answered
 *  in the page, in a box narrower than the width at which it docks its
 *  side columns, so its bar fits the docs column. */
export function EditorStyleLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
    </div>
  );
}
