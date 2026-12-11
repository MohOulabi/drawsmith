import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { sample } from '../samples';

const SOURCE = sample('flowchart/checkout-flow.mmd');

/** A PDF written by a Server Component when the page is built, or what
 *  stopped it. */
async function written(): Promise<string> {
  'use cache';
  try {
    const result = await renderDiagramPdf(SOURCE, { paper: { size: 'a4' } });
    if (result.status !== 'ok')
      return result.status === 'error' ? result.message : result.status;
    return [
      `${result.pdf.length} bytes`,
      ...result.warnings.map(w => w.message),
    ].join('\n');
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export default async function Page() {
  const made = await written();
  return (
    <article>
      <h1>A PDF in a Server Component</h1>
      <pre className='status' data-server-pdf>
        {made}
      </pre>
    </article>
  );
}
