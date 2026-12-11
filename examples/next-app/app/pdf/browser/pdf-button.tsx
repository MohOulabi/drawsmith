'use client';

import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { useState } from 'react';

// Writes the PDF in the page itself, with nothing sent to the server.
export function PdfButton({ source }: { source: string }) {
  const [made, setMade] = useState('');
  return (
    <p>
      <button
        type='button'
        className='switch'
        onClick={async () => {
          const result = await renderDiagramPdf(source, {
            paper: { size: 'a4' },
          });
          setMade(
            result.status === 'ok'
              ? `${result.pdf.length} bytes, ${result.warnings.length} warnings`
              : result.status
          );
        }}
      >
        Write a PDF here
      </button>{' '}
      <output data-browser-pdf={made}>{made}</output>
    </p>
  );
}
