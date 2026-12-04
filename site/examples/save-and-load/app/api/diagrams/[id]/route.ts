import { coerceDoc } from '@drawsmith/core';
import { isDiagramId, writeDiagram } from '../../../../lib/diagram-store';

// [!mark route:16]
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isDiagramId(id))
    return new Response('No such diagram.', { status: 404 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response('The body is not JSON.', { status: 400 });
  }
  // [!note Anything can arrive from a browser, so this repairs it into a valid diagram first.]
  await writeDiagram(id, coerceDoc(body).doc);
  return new Response(null, { status: 204 });
}
