'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { OrderEditor } from './fonts/app/edit/order-editor';
import doc from './fonts/app/order-flow.json';
import { brandFonts } from './fonts/lib/brand-fonts';

const initialDoc = coerceDoc(doc).doc;

/** The fonts page's editor, with the faces' rules the reader's layout
 *  writes, and its saves answered in the page. */
export function FontsLive() {
  return (
    <>
      <style>{fontFaceCss(brandFonts)}</style>
      <OrderEditor initialDoc={initialDoc} />
    </>
  );
}
