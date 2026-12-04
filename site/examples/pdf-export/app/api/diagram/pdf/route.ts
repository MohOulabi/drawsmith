import { type PdfPaper, renderDiagramPdf } from '@drawsmith/export/pdf';
import { ORDER_FLOW } from '../../../pdf/order-flow';

// [!mark papers:6] [!note A sheet centres the diagram inside a margin of 36 points and only ever scales it down.]
const PAPERS: Record<string, PdfPaper> = {
  fit: 'fit',
  a4: { size: 'a4', margin: 36 },
  letter: { size: 'letter', margin: 36 },
  a3: { size: 'a3', margin: 36 },
};

// [!mark route:18]
export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get('paper') ?? 'fit';
  const result = await renderDiagramPdf(ORDER_FLOW, {
    paper: PAPERS[asked] ?? 'fit',
    title: 'Order flow', // [!note The PDF's title, which readers show in their window bar.]
  });
  if (result.status !== 'ok') {
    const why = result.status === 'error' ? result.message : result.status; // [!note It never throws. Without harfbuzzjs the message says how to install it.]
    return new Response(`The PDF could not be made: ${why}`, { status: 500 });
  }
  return new Response(result.pdf, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="order-flow.pdf"',
      'x-page-size': `${Math.round(result.width)} by ${Math.round(result.height)}`,
    },
  });
}
