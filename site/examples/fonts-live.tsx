'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { brandFonts } from './fonts/src/brand-fonts';
import { OrderEditor } from './fonts/src/order-editor';
import doc from './fonts/src/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The fonts page's editor, with the faces' rules the reader's
 *  `src/main.tsx` writes, and its saves answered in the page. */
export function FontsLive() {
  return (
    <>
      <style>{fontFaceCss(brandFonts)}</style>
      <OrderEditor initialDoc={initialDoc} />
    </>
  );
}
