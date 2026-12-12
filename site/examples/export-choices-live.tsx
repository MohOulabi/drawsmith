'use client';

import { coerceDoc } from '@drawsmith/core';
import doc from './export-choices/src/order-flow.json';
import { PictureEditor } from './export-choices/src/picture-editor';

const initialDoc = coerceDoc(doc).doc;

/** The export page's editor, as its page gives it the order flow. */
export function ExportChoicesLive() {
  return <PictureEditor initialDoc={initialDoc} />;
}
