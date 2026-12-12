import { coerceDoc } from '@drawsmith/core';
import {
  isDiagramId,
  listDiagrams,
  readDiagram,
  writeDiagram,
} from './diagram-store';

/** The id at the end of the address, as in `/api/diagrams/order-flow`. */
function idOf(request: Request): string {
  const last = new URL(request.url).pathname.split('/').pop() ?? '';
  return decodeURIComponent(last);
}

// [!mark list:4] [!note GET /api/diagrams: the ids of every diagram kept.]
export async function list(): Promise<Response> {
  return Response.json(await listDiagrams());
}

// [!mark read:6] [!note GET /api/diagrams/<id>: one diagram. An id not seen yet is a new, empty one.]
export async function read(request: Request): Promise<Response> {
  const doc = await readDiagram(idOf(request));
  if (!doc) return new Response('No such diagram.', { status: 404 });
  return Response.json(doc);
}

// [!mark save:13] [!note PUT /api/diagrams/<id>: stores what the editor sends.]
export async function save(request: Request): Promise<Response> {
  const id = idOf(request);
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
