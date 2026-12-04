import { coerceDoc } from '@drawsmith/core';
import { writeWorkflow } from '../../../lib/workflow-store';

// [!mark route:11]
export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response('The body is not JSON.', { status: 400 });
  }
  // [!note Repairs what arrived into a valid diagram. Each step's settings in its meta are kept as they are.]
  const { doc } = coerceDoc(body);
  await writeWorkflow(doc);
  return new Response(null, { status: 204 });
}
