/* The PDF example asks its route for the PDF, and the site has no server.
   Importing this file answers those requests in the page, once, with the
   PDFs the example's own route made, kept in `public/examples/pdf-export`.
   `scripts/site-pdf-answers.test.ts` holds those files to what the route
   makes today. In an app the route answers. */

import { PDF_PAGE_SIZES } from './pdf-export-sizes';

const ROUTE = '/api/diagram/pdf?paper=';

if (typeof window !== 'undefined' && !('drawsmithAnswersPdfs' in window)) {
  Object.assign(window, { drawsmithAnswersPdfs: true });
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const address = String(input);
    const paper = address.startsWith(ROUTE) ? address.slice(ROUTE.length) : '';
    const size = PDF_PAGE_SIZES[paper];
    if (!size) return send(input, init);
    const made = await send(`/examples/pdf-export/${paper}.pdf`);
    return new Response(await made.blob(), {
      status: made.status,
      headers: { 'content-type': 'application/pdf', 'x-page-size': size },
    });
  };
}
