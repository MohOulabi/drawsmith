import { renderDiagramPng } from '@drawsmith/export/node';
import { readDiagram } from './diagram-store';

// [!mark png:13]
export async function GET(): Promise<Response> {
  const doc = await readDiagram(); // [!note Read on every request, so the picture is always the diagram as saved now.]
  const result = await renderDiagramPng(doc, { scale: 2 });
  // [!note It never throws. A diagram it cannot draw comes back with a status and a reason.]
  if (result.status !== 'ok') {
    return new Response('The diagram could not be drawn.', { status: 500 });
  }
  // [!note The PNG's bytes go into the Response as they come back, with no copy.]
  return new Response(result.png, {
    headers: {
      'content-type': 'image/png',
      'content-disposition': 'inline; filename="order-flow.png"',
    },
  });
}
