'use client';

import { fontFaceCss } from '@drawsmith/core/font-set';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { Services } from './mono-font-set/app/services';

/** The fonts page's monospace diagram, with the faces' rules the reader's
 *  layout writes. */
export function MonoFontSetLive() {
  return (
    <>
      <style>{fontFaceCss(MONO_FONT_SET)}</style>
      <Services />
    </>
  );
}
