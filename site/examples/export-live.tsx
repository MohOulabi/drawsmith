'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { OrderEditor } from './export/app/edit/order-editor';
import doc from './export/app/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The export page's editor, with its saves answered in the page. */
export function ExportLive() {
  return <OrderEditor initialDoc={initialDoc} />;
}
