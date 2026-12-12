'use client';

import './page-answers-saves';
import App from './floating-ready-made/src/App';

/** The ready-made editor with its floating parts, with its saves answered
 *  in the page, in a box narrower than the width at which it docks its
 *  side columns, so its bar fits the docs column. */
export function FloatingReadyMadeLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App />
    </div>
  );
}
