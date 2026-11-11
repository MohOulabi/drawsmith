import type { DiagramDoc } from '../model/types';
import { type Issue, MAX_ISSUES } from './issues';

export { MAX_ISSUES } from './issues';

import { DocSchema } from './schemas';
import { checkStructure } from './structure';
import { toIssues } from './zod-issues';

/** The result of `validateDoc`. */
export type ValidateResult =
  | { ok: true; doc: DiagramDoc }
  | { ok: false; issues: Issue[] };

/**
 * Checks that `input` is a valid v1 document, strictly: unknown keys, values
 * outside their vocabulary, non-finite numbers, non-positive sizes, duplicate
 * ids, dangling references and group cycles are all issues.
 *
 * Returns the input itself, typed, when it is valid (it is not copied), or the
 * issues found, each with a path, a stable code and a message. Field issues
 * come first, then structural ones, each in document order. Never throws.
 *
 * This is "strict out". Tolerant input from models goes through
 * `coerceDoc`.
 */
export function validateDoc(input: unknown): ValidateResult {
  let issues: Issue[];
  try {
    const parsed = DocSchema.safeParse(input);
    issues = parsed.success ? [] : toIssues(parsed.error.issues, input);
    issues.push(...checkStructure(input));
  } catch (error) {
    return {
      ok: false,
      issues: [
        {
          path: '',
          code: 'invalid-input',
          message: `The input could not be read: ${error instanceof Error ? error.message : String(error)}.`,
        },
      ],
    };
  }
  if (issues.length === 0) return { ok: true, doc: input as DiagramDoc };
  if (issues.length > MAX_ISSUES) {
    const more = issues.length - MAX_ISSUES;
    issues = issues.slice(0, MAX_ISSUES);
    issues.push({
      path: '',
      code: 'too-many-issues',
      message: `${more} more issue${more === 1 ? '' : 's'} not shown.`,
    });
  }
  return { ok: false, issues };
}
