import { coerceDoc } from '@drawsmith/core';
import { validateDoc } from '@drawsmith/core/validate';

// What a request handler does with a document a model or an API caller
// sent: refuse it with every issue, or take the repaired one and say what
// was changed.
export function readSentDocument(text: string, strict: boolean) {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { status: 400, issues: ['The text is not JSON.'] };
  }
  if (strict) {
    const result = validateDoc(json);
    return result.ok
      ? { status: 200, doc: result.doc }
      : {
          status: 422,
          issues: result.issues.map(i => `${i.path}: ${i.message} [${i.code}]`),
        };
  }
  const { doc, notes } = coerceDoc(json);
  return { status: 200, doc, notes: notes.map(n => `${n.path}: ${n.code}`) };
}
