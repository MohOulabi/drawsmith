'use client';

import { fontFaceCss } from '@drawsmith/core/font-set';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import App from './mono-font-set/src/App';

/** The fonts page's monospace diagram, with the faces' rules the reader's
 *  `src/main.tsx` writes. */
export function MonoFontSetLive() {
  return (
    <>
      <style>{fontFaceCss(MONO_FONT_SET)}</style>
      <App />
    </>
  );
}
