import { coerceFile } from '@drawsmith/core/file';
import { writeDiagram } from '../../../lib/diagram-store';

// [!mark route:11]
export async function PUT(request: Request) {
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
