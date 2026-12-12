'use client';

import './page-answers-saves';
import App from './editor-panels-guide/src/App';

/** The ready-made editor with panels of your own, with its saves answered
 *  in the page. The box is held under the width at which the editor docks
 *  its inspector, so in the docs column the canvas keeps its room and the
 *  inspector opens over it from the bar. */
export function EditorPanelsLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
    </div>
  );
}
