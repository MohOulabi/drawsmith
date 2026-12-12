import { coerceDoc } from '@drawsmith/core';
import { readWorkflow, writeWorkflow } from './workflow-store';

// [!mark get:3] [!note Answers a request for the saved workflow, for a page that opens it from the browser.]
export async function GET(): Promise<Response> {
  return Response.json(await readWorkflow());
}

// [!mark put:11]
export async function PUT(request: Request): Promise<Response> {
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
