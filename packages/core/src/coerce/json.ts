import { LIMITS } from '../model/constants';
import type { JsonValue } from '../model/types';
import type { Notes } from './notes';
import { note } from './notes';

/** How many values may be copied again because the same object appears more
 *  than once in the input. JSON input never shares objects; a JavaScript
 *  caller can, and sharing is how a small object graph spells an enormous
 *  tree, so repeats are copied only up to this many values. */
const SHARED_VALUES = 1_000_000;

/** State for copying JSON values across one `coerceDoc` call. */
export interface JsonCopy {
  notes: Notes;
  /** Objects and arrays on the current path, to cut cycles. */
  onPath: Set<object>;
  /** Values copied so far, and the count each copied object took. */
  count: number;
  sizes: WeakMap<object, number>;
  /** Values copied again for objects seen before. */
  shared: number;
}

/** Fresh copy state. */
export function jsonCopy(notes: Notes): JsonCopy {
  return {
    notes,
    onPath: new Set(),
    count: 0,
    sizes: new WeakMap(),
    shared: 0,
  };
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Copies `value` as plain JSON that `meta` accepts, the way `JSON.stringify`
 * would write it where it can: non-finite numbers become null, and so does
 * anything left out of an array. Left out, each with a note: values that are
 * not JSON (functions, symbols, bigints, class instances), cycles, `__proto__`
 * keys, and objects nested `LIMITS.metaDepth` levels or deeper. `depth` is how
 * deep `value` sits below the `meta` object. Returns undefined when the value
 * is left out.
 */
export function toJson(
  value: unknown,
  depth: number,
  path: PropertyKey[],
  copy: JsonCopy
): JsonValue | undefined {
  copy.count++;
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return value;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    note(
      copy.notes,
      path,
      'repaired-meta',
      `${value} is not JSON; wrote null.`
    );
    return null;
  }
  if (typeof value !== 'object') {
    note(
      copy.notes,
      path,
      'repaired-meta',
      `A ${typeof value} is not JSON; left out.`
    );
    return undefined;
  }
  const isArray = Array.isArray(value);
  if (!isArray && !isPlainObject(value)) {
    note(
      copy.notes,
      path,
      'repaired-meta',
      'Only plain objects and arrays are JSON; left out.'
    );
    return undefined;
  }
  if (copy.onPath.has(value)) {
    note(
      copy.notes,
      path,
      'repaired-meta',
      'The value refers back to itself; left out.'
    );
    return undefined;
  }
  if (depth >= LIMITS.metaDepth) {
    note(
      copy.notes,
      path,
      'repaired-meta',
      `Meta may nest at most ${LIMITS.metaDepth} levels deep; left out.`
    );
    return undefined;
  }
  const seen = copy.sizes.get(value);
  if (seen !== undefined) {
    copy.shared += seen;
    if (copy.shared > SHARED_VALUES) {
      note(
        copy.notes,
        path,
        'repaired-meta',
        'The same object appears too many times; left out.'
      );
      return undefined;
    }
  }
  const start = copy.count;
  copy.onPath.add(value);
  let out: JsonValue;
  if (isArray) {
    const list: JsonValue[] = [];
    for (let i = 0; i < value.length; i++) {
      path.push(i);
      list.push(toJson(value[i], depth + 1, path, copy) ?? null);
      path.pop();
    }
    out = list;
  } else {
    const record: { [key: string]: JsonValue } = {};
    for (const key of Object.keys(value)) {
      path.push(key);
      if (key === '__proto__')
        note(copy.notes, path, 'dropped-forbidden-key', 'Left out.');
      else {
        const v = toJson(
          (value as Record<string, unknown>)[key],
          depth + 1,
          path,
          copy
        );
        if (v !== undefined) record[key] = v;
      }
      path.pop();
    }
    if (Object.getOwnPropertySymbols(value).length > 0)
      note(
        copy.notes,
        path,
        'repaired-meta',
        'Symbol keys are not JSON; left out.'
      );
    out = record;
  }
  copy.onPath.delete(value);
  if (seen === undefined) copy.sizes.set(value, copy.count - start);
  return out;
}
