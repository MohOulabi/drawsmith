import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { sample } from '../../samples';

// A PDF written on the server when it is asked for.
export async function GET(request: Request) {
  const paper = new URL(request.url).searchParams.get('paper') ?? 'a4';
  const result = await renderDiagramPdf(sample('flowchart/checkout-flow.mmd'), {
    paper: paper === 'fit' ? 'fit' : { size: 'a4' },
  });
  if (result.status !== 'ok')
    return Response.json(
      [result.status === 'error' ? result.message : result.status],
      { status: 500 }
    );
  // ?warnings gives what was said while writing it, for the check
  if (new URL(request.url).searchParams.has('warnings'))
    return Response.json(result.warnings.map(w => w.message));
  return new Response(result.pdf, {
    headers: {
      'content-type': 'application/pdf',
      'x-pdf-warnings': String(result.warnings.length),
    },
  });
}
