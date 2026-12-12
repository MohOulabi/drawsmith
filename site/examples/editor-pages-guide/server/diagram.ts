import { coerceFile } from '@drawsmith/core/file';
import { readDiagram, writeDiagram } from './diagram-store';

// [!mark get:3] [!note Answers a request for the saved file, for a page that opens it from your server.]
export async function GET(): Promise<Response> {
  return Response.json(await readDiagram());
}

// [!mark route:11]
export async function PUT(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response('The body is not JSON.', { status: 400 });
  }
  // [!note Repairs what arrives into a valid file, every page included.]
  const { file } = coerceFile(body);
  await writeDiagram(file);
  return new Response(null, { status: 204 });
}
