import { coerceDoc } from '@drawsmith/core';
import { writeDiagram } from '../../../lib/diagram-store';

// [!mark route:11]
export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response('The body is not JSON.', { status: 400 });
  }
  // [!note Anything can arrive from a browser, so this repairs it into a valid diagram first.]
  const { doc } = coerceDoc(body);
  await writeDiagram(doc);
  return new Response(null, { status: 204 });
}
