import { coerceDoc } from '@drawsmith/core';
import { readDiagram, writeDiagram } from './diagram-store';

// [!mark get:3] [!note Answers a request for the saved diagram, for a page that opens it from your server.]
export async function GET(): Promise<Response> {
  return Response.json(await readDiagram());
}

// [!mark put:11]
export async function PUT(request: Request): Promise<Response> {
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
