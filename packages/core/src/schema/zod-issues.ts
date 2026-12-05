import type * as z from 'zod/mini';

import type { Issue, IssueCode } from './issues';
import { formatPath, isIssueCode } from './issues';

type ZodIssue = z.core.$ZodIssue;

const TYPE_NAMES: Record<string, string> = {
  int: 'an integer',
  number: 'a number',
  string: 'a string',
  boolean: 'true or false',
  array: 'an array',
  object: 'an object',
};

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'number' && !Number.isFinite(value))
    return String(value);
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

function list(values: readonly unknown[]): string {
  const shown = values.slice(0, 12).map(v => JSON.stringify(v));
  return values.length > 12 ? `${shown.join(', ')}, ...` : shown.join(', ');
}

const CODE_MESSAGES: Partial<Record<IssueCode, string>> = {
  'invalid-color': 'Expected a palette key or a hex colour such as #0ea5e9.',
  'invalid-shape': 'Expected a built-in shape or custom:<name>.',
  'invalid-layout': 'Expected "layered", "radial", "tree" or custom:<name>.',
  'invalid-kind': 'Expected a built-in kind or custom:<name>.',
  'invalid-font': 'Expected a font key or a plain font family name.',
  'invalid-icon': 'Expected an icon key such as "server" or "aws:lambda".',
  'invalid-link':
    'Expected an http, https or mailto URL, or a relative reference.',
  'invalid-port':
    'Expected a side (top, right, bottom, left) or a port name of letters, digits, "_", "." and "-" (not "auto").',
};

function required(path: string): Issue {
  return path === 'version'
    ? {
        path,
        code: 'required',
        message:
          'Missing "version"; it is required and is always 1. coerceDoc adds it.',
      }
    : { path, code: 'required', message: 'Required.' };
}

const MISSING: unique symbol = Symbol('missing');

/** The value at `path` in `root`, or `MISSING` when a step is absent. Read
 *  from the input rather than from the issue, because asking zod to keep
 *  inputs makes it serialise them, which is slow on hostile input. */
function valueAt(root: unknown, path: readonly PropertyKey[]): unknown {
  let at: unknown = root;
  for (const key of path) {
    if (typeof at !== 'object' || at === null || !Object.hasOwn(at, key))
      return MISSING;
    at = (at as Record<PropertyKey, unknown>)[key];
  }
  return at;
}

/**
 * The one branch of a failed union whose input had the right type, if there
 * is exactly one. Zod 4.4 wraps an object branch that failed only on unknown
 * keys in an `invalid_union`; later 4.x releases report that branch's issues
 * directly. Unwrapping it here gives the same issues on both.
 */
function matchedBranch(
  issue: ZodIssue & { code: 'invalid_union' }
): readonly ZodIssue[] | undefined {
  const matched = issue.errors.filter(
    branch =>
      branch.length > 0 &&
      !branch.some(
        i =>
          i.path.length === 0 &&
          (i.code === 'invalid_type' || i.code === 'invalid_value')
      )
  );
  return matched.length === 1 ? matched[0] : undefined;
}

/** Turns zod issues on `input` into stable `Issue`s, one per problem. */
export function toIssues(
  zodIssues: readonly ZodIssue[],
  input: unknown,
  base: readonly PropertyKey[] = []
): Issue[] {
  const out: Issue[] = [];
  for (const issue of zodIssues) {
    const path = [...base, ...issue.path];
    const at = formatPath(path);
    const value = valueAt(input, path);
    // Schemas that should report a specific code carry it as their error.
    if (isIssueCode(issue.message)) {
      out.push({
        path: at,
        code: issue.message,
        message: CODE_MESSAGES[issue.message] ?? issue.message,
      });
      continue;
    }
    switch (issue.code) {
      case 'invalid_type': {
        const expected =
          TYPE_NAMES[issue.expected] ?? `a value of type ${issue.expected}`;
        if (value === MISSING || value === undefined) out.push(required(at));
        else
          out.push({
            path: at,
            code: 'invalid-type',
            message: `Expected ${expected}, got ${describe(value)}.`,
          });
        break;
      }
      case 'unrecognized_keys':
        // `__proto__` is reported as a forbidden key by the structural pass.
        // Zod 4.4 does not list it here and later releases do.
        for (const key of issue.keys) {
          if (key === '__proto__') continue;
          out.push({
            path: formatPath([...path, key]),
            code: 'unknown-key',
            message: `Unknown field "${key}". Put host data in meta. A document from a newer Drawsmith release loads through coerceDoc, which keeps fields it does not know.`,
          });
        }
        break;
      case 'invalid_value':
        out.push(
          value === MISSING || value === undefined
            ? required(at)
            : at === 'version'
              ? {
                  path: at,
                  code: 'unsupported-version',
                  message: `Unsupported version ${typeof value === 'number' ? value : describe(value)}; this validator reads version 1.`,
                }
              : {
                  path: at,
                  code: 'invalid-value',
                  message: `Expected one of ${list(issue.values)}.`,
                }
        );
        break;
      case 'too_small':
      case 'too_big': {
        const small = issue.code === 'too_small';
        const bound = small ? issue.minimum : issue.maximum;
        const unit =
          issue.origin === 'string'
            ? ' characters'
            : issue.origin === 'array'
              ? ' items'
              : '';
        const strict = issue.inclusive === false;
        const relation = small
          ? strict
            ? 'greater than'
            : 'at least'
          : strict
            ? 'less than'
            : 'at most';
        out.push({
          path: at,
          code: small ? 'too-small' : 'too-big',
          message: `Must be ${relation} ${String(bound)}${unit}.`,
        });
        break;
      }
      case 'custom': {
        const code = issue.params?.code;
        out.push({
          path: at,
          code: isIssueCode(code) ? code : 'invalid-value',
          message: issue.message,
        });
        break;
      }
      case 'invalid_union': {
        const branch = matchedBranch(issue);
        if (branch) {
          out.push(...toIssues(branch, input, path));
          break;
        }
        out.push({
          path: at,
          code: 'invalid-value',
          message: 'Matches none of the allowed forms.',
        });
        break;
      }
      default:
        out.push({ path: at, code: 'invalid-value', message: issue.message });
    }
  }
  return out;
}
