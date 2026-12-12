import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { ORDER_FLOW } from '../src/order-flow';
import { paperFor } from '../src/papers';

// [!mark route:17]
export async function GET(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams.get('paper'); // [!note The same values the button offers, such as ?paper=letter.]
  const result = await renderDiagramPdf(ORDER_FLOW, {
    paper: paperFor(asked),
    title: 'Order flow',
  });
  if (result.status !== 'ok') {
    const why = result.status === 'error' ? result.message : result.status;
    return new Response(`The PDF could not be made: ${why}`, { status: 500 });
  }
  return new Response(result.pdf, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="order-flow.pdf"',
    },
  });
}
