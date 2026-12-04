/* The PDF is sent as it is: a `Response` takes the bytes with no copy, in
   its types and when it runs. */

import { describe, expect, it } from 'vitest';
import { renderDiagramPdf } from './index';

describe('a PDF', () => {
  it('goes into a Response with no copy', async () => {
    const result = await renderDiagramPdf('flowchart LR\n  A --> B');
    if (result.status !== 'ok') throw new Error(result.status);
    const sent = new Response(result.pdf, {
      headers: { 'content-type': 'application/pdf' },
    });
    expect(new Uint8Array(await sent.arrayBuffer())).toEqual(result.pdf);
    expect(result.pdf.buffer).toBeInstanceOf(ArrayBuffer);
  });
});
