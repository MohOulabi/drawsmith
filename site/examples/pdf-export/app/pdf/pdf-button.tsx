'use client';

import { useState } from 'react';

// Each value is one the route reads from ?paper=.
const PAPERS = [
  { value: 'fit', label: 'Diagram size' },
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'Letter' },
  { value: 'a3', label: 'A3' },
];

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

  // [!mark fetch:12]
  async function downloadPdf() {
    setStatus('Making the PDF…');
    const response = await fetch(`/api/diagram/pdf?paper=${paper}`); // [!note The PDF is made on your server. The browser only saves the file.]
    if (!response.ok) {
      setStatus('The PDF could not be made.');
      return;
    }
    const pdf = await response.blob();
    saveFile(pdf, 'order-flow.pdf');
    const sheet = response.headers.get('x-page-size'); // [!note The route says the page's size in points, 72 to the inch.]
    setStatus(`Downloaded order-flow.pdf, ${sheet} points.`);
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
