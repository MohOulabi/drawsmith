import { LIMITS } from '../model/constants';
import type { IssueCode } from './issues';

/** A problem inside a `meta` value, with its path relative to that value. */
export interface MetaProblem {
  path: PropertyKey[];
  code: IssueCode;
  message: string;
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Checks that `value` is a JSON object: plain objects, arrays, strings, finite
 * numbers, booleans and null, at most `LIMITS.metaDepth` levels deep, with no
 * `__proto__` key and no cycles. Walks with an explicit stack, so a hostile
 * input cannot overflow the call stack. Stops at the first `limit` problems.
 */
export function checkMeta(value: unknown, limit = 20): MetaProblem[] {
  const problems: MetaProblem[] = [];
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    !isPlainObject(value)
  ) {
    problems.push({
      path: [],
      code: 'invalid-type',
      message: 'Expected a JSON object.',
    });
    return problems;
  }
  const onPath = new Set<object>();
  type Frame = { value: unknown; path: PropertyKey[]; exit?: object };
  const stack: Frame[] = [{ value, path: [] }];
  while (stack.length > 0 && problems.length < limit) {
    const frame = stack.pop() as Frame;
    if (frame.exit) {
      onPath.delete(frame.exit);
      continue;
    }
    const { value: v, path } = frame;
    if (v === null || typeof v === 'string' || typeof v === 'boolean') continue;
    if (typeof v === 'number') {
      if (!Number.isFinite(v))
        problems.push({
          path,
          code: 'invalid-meta',
          message: 'Numbers in meta must be finite.',
        });
      continue;
    }
    if (typeof v !== 'object') {
      problems.push({
        path,
        code: 'invalid-meta',
        message: `A value of type ${typeof v} is not JSON.`,
      });
      continue;
    }
    if (!Array.isArray(v) && !isPlainObject(v)) {
      problems.push({
        path,
        code: 'invalid-meta',
        message: 'Only plain objects and arrays are JSON values.',
      });
      continue;
    }
    if (onPath.has(v)) {
      problems.push({
        path,
        code: 'invalid-meta',
        message: 'The value refers back to itself.',
      });
      continue;
    }
    if (path.length >= LIMITS.metaDepth) {
      problems.push({
        path,
        code: 'too-deep',
        message: `Meta may nest at most ${LIMITS.metaDepth} levels deep.`,
      });
      continue;
    }
    onPath.add(v);
    stack.push({ value: undefined, path, exit: v });
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--)
        stack.push({ value: v[i], path: [...path, i] });
      continue;
    }
    const keys = Object.keys(v);
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i] as string;
      if (key === '__proto__') {
        problems.push({
          path: [...path, key],
          code: 'forbidden-key',
          message: 'The key "__proto__" is not allowed.',
        });
        continue;
      }
      stack.push({
        value: (v as Record<string, unknown>)[key],
        path: [...path, key],
      });
    }
    if (Object.getOwnPropertySymbols(v).length > 0)
      problems.push({
        path,
        code: 'invalid-meta',
        message: 'Symbol keys are not JSON.',
      });
  }
  return problems;
}
