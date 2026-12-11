import { renderDiagramPng } from '@drawsmith/export/node';
import { sample } from '../../samples';

// A PNG drawn on the server when it is asked for, sent as it comes back.
export async function GET(request: Request) {
  const dark = new URL(request.url).searchParams.get('colors') === 'dark';
  const result = await renderDiagramPng(sample('flowchart/checkout-flow.mmd'), {
    colors: dark ? 'dark' : 'light',
  });
  if (result.status !== 'ok')
    return new Response(`not drawn: ${result.status}`, { status: 500 });
  return new Response(result.png, {
    headers: { 'content-type': 'image/png' },
  });
}
