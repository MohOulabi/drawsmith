import { renderDiagramPdf } from '@drawsmith/export/pdf';
import { SHOP_PAGES } from './shop-pages';

// [!mark route:19]
export async function GET(): Promise<Response> {
  const result = await renderDiagramPdf(SHOP_PAGES, {
    paper: { size: 'a4', margin: 36 }, // [!note Every page on an A4 sheet. With 'fit' each page is its own diagram's size.]
  });
  if (result.status !== 'ok') {
    const page = result.page ? ` on the page ${result.page}` : ''; // [!note A page that cannot be drawn is named.]
    const why = result.status === 'error' ? result.message : result.status;
    return new Response(`The PDF could not be made${page}: ${why}`, {
      status: 500,
    });
  }
  return new Response(result.pdf, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline; filename="shop.pdf"',
      'x-pages': String(result.pages?.length ?? 1), // [!note Each page's size is in pages, in order.]
    },
  });
}
