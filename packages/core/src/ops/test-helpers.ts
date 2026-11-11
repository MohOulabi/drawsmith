/* Test support for the op tests: apply, check the promises every applied
   batch keeps, and return what the test looks at. */

import { expect } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { validateDoc } from '../schema/validate';
import { applyOps } from './apply';
import type { OpIssue, OpsApplied } from './result';

/** A document from a loose literal, for brevity in tests. */
export function doc(d: Record<string, unknown>): DiagramDoc {
  return { version: 1, nodes: [], edges: [], ...d } as DiagramDoc;
}

/** Applies `ops`, which must apply; checks the result is valid and that the
 *  inverse restores `before` exactly. */
export function ok(before: DiagramDoc, ops: unknown[]): OpsApplied {
  const text = JSON.stringify(before);
  const r = applyOps(before, ops);
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.issue)}`);
  const valid = validateDoc(r.doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  const back = applyOps(r.doc, r.inverse);
  if (!back.ok)
    throw new Error(`inverse refused: ${JSON.stringify(back.issue)}`);
  expect(JSON.stringify(back.doc)).toBe(text);
  expect(JSON.stringify(before)).toBe(text);
  return r;
}

/** Applies `ops`, which must be refused, and returns why. */
export function refused(before: DiagramDoc, ops: unknown[]): OpIssue {
  const r = applyOps(before, ops);
  if (r.ok) throw new Error(`applied: ${JSON.stringify(r.doc)}`);
  expect(r.doc).toBe(before);
  return r.issue;
}
