'use client';

import './page-answers-saves';
import { coerceDoc } from '@drawsmith/core';
import { OrderEditor } from './save-to-your-server/app/edit/order-editor';
import doc from './save-to-your-server/app/order-flow.json';

const initialDoc = coerceDoc(doc).doc;

/** The save page's editor, with its saves answered in the page. */
export function SaveToYourServerLive() {
  return <OrderEditor initialDoc={initialDoc} />;
}
