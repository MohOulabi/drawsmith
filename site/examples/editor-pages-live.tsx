'use client';

import './page-answers-saves';
import { coerceFile } from '@drawsmith/core/file';
import App from './editor-pages-guide/src/App';
import pages from './editor-pages-guide/src/order-pages.json';
import { SavesLine } from './saves-line';

const initialFile = coerceFile(pages).file;

/** The pages guide's example, with its saves answered in the page and
 *  held under the width at which the editor docks its side columns, as
 *  the other ready-made editor guides are. */
export function EditorPagesLive() {
  return (
    <div style={{ maxWidth: 700, marginInline: 'auto' }}>
      <App file={initialFile} />
      <SavesLine />
    </div>
  );
}
