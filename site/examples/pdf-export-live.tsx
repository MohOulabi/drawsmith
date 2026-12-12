'use client';

import { Diagram } from '@drawsmith/react';
import { ORDER_FLOW } from './pdf-export/src/order-flow';
import { PdfButton } from './pdf-export/src/pdf-button';

/** What the PDF example's app shows, inside the docs page's own main. The
 *  button makes the PDF in the page, as it does in the reader's app. */
export function PdfExportLive() {
  return (
    <div className='flex flex-col gap-3'>
      <Diagram source={ORDER_FLOW} title='Order flow' />
      <PdfButton />
    </div>
  );
}
