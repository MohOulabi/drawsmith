'use client';

import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { useState } from 'react';
import { ORDER_FLOW } from './order-flow';
import { PAPERS, paperFor } from './papers';

function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PdfButton() {
  const [paper, setPaper] = useState('a4');
  const [status, setStatus] = useState('');

  // [!mark make:17]
  async function downloadPdf() {
    setStatus('Making the PDF…');
    const result = await renderDiagramPdf(ORDER_FLOW, {
      paper: paperFor(paper),
      title: 'Order flow', // [!note The PDF's title, which readers show in their window bar.]
    });
    if (result.status !== 'ok') {
      // [!note It never throws. Without harfbuzzjs the message says how to install it.]
      setStatus('The PDF could not be made.');
      return;
    }
    // [!mark save:4] [!note The PDF is made in the page. Nothing is sent anywhere.]
    saveFile(
      new Blob([result.pdf], { type: 'application/pdf' }),
      'order-flow.pdf'
    );
    const size = `${Math.round(result.width)} by ${Math.round(result.height)}`; // [!note The page's size in points, 72 to the inch.]
    setStatus(`Downloaded order-flow.pdf, ${size} points.`);
  }

  return (
    <div className='flex flex-wrap items-center gap-2'>
      <label className='flex items-center gap-1 text-sm'>
        Paper
        <select value={paper} onChange={event => setPaper(event.target.value)}>
          {PAPERS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type='button'
        className='rounded-md border border-neutral-400 px-3 py-1 text-sm'
        onClick={downloadPdf}
      >
        Download PDF
      </button>
      <span role='status' className='text-sm'>
        {status}
      </span>
    </div>
  );
}
