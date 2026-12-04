'use client';

import './pdf-export-answers';
import { Diagram } from '@drawsmith/react';
import { ORDER_FLOW } from './pdf-export/app/pdf/order-flow';
import { PdfButton } from './pdf-export/app/pdf/pdf-button';

/** What the PDF page shows, inside the docs page's own main, with the
 *  button's requests answered in the page. */
export function PdfExportLive() {
  return (
    <div className='flex flex-col gap-3'>
      <Diagram source={ORDER_FLOW} title='Order flow' />
      <PdfButton />
    </div>
  );
}
