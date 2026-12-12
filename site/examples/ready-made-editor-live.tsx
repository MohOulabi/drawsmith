'use client';

import './page-answers-saves';
import App from './ready-made-editor/src/App';
import { SavesLine } from './saves-line';

/** The ready-made editor guide's example, with its saves answered in the
 *  page. The box is held under the width at which the editor docks its
 *  side columns, so in the docs column its bar fits and the lists and the
 *  inspector open over the canvas. That layout hides the bar's Saved, so
 *  the line under it says when a save went. */
export function ReadyMadeEditorLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
      <SavesLine />
    </div>
  );
}
