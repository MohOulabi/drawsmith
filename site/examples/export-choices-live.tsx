'use client';

import { coerceDoc } from '@drawsmith/core';
import { PictureEditor } from './export-choices/app/export/picture-editor';
import doc from './export-choices/app/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The export page's editor, as its page gives it the order flow. */
export function ExportChoicesLive() {
  return <PictureEditor initialDoc={initialDoc} />;
}
