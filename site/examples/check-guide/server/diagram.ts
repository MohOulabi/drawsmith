import { runRules } from '@drawsmith/core';
import { validateDoc } from '@drawsmith/core/validate';
import { RULES } from '../src/rules';
import { writeDiagram } from './diagram-store';

// [!mark route:14]
export async function PUT(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response('The body is not JSON.', { status: 400 });
  }
  // [!note Strict: anything that is not a valid diagram is refused, with every issue and where it is.]
  const checked = validateDoc(body);
  if (!checked.ok) return Response.json(checked.issues, { status: 422 });
  // [!note Then your own rules, the same ones the editor shows.]
  const findings = runRules(checked.doc, RULES);
  if (findings.length > 0) return Response.json(findings, { status: 422 });
  await writeDiagram(checked.doc);
  return new Response(null, { status: 204 });
}
