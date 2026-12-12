import { renderDiagramPng } from '@drawsmith/export/node';
import { brandFonts } from '../src/brand-fonts'; // [!code ++]
import { readDiagram } from './diagram-store';

export async function GET(): Promise<Response> {
  const doc = await readDiagram();
  // [!mark route] [!note Measures with the tables and draws with the TrueType files the set names.]
  const result = await renderDiagramPng(doc, { scale: 2, fontSet: brandFonts });
  if (result.status !== 'ok') {
    return new Response('The diagram could not be drawn.', { status: 500 });
  }
  return new Response(result.png, {
    headers: {
      'content-type': 'image/png',
      'content-disposition': 'inline; filename="order-flow.png"',
    },
  });
}
