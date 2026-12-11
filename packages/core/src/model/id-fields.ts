/* Fields of a host's own that hold the id of another element, as a kind
   names them (`Kind.editing.idFields`): read by what copies elements, so
   a copy names the copies of what it named. Plain functions of a path
   and an element, with no kind in them, so the stream module can take
   the paths alone. */

import type { Id } from './types';

type Rec = Record<string, unknown>;

/** The value at `path` (`meta.stage`) of `el`, or undefined. */
function readPath(el: unknown, path: readonly string[]): unknown {
  let at: unknown = el;
  for (const key of path) {
    if (!at || typeof at !== 'object') return undefined;
    at = (at as Rec)[key];
  }
  return at;
}

/** `el` with `value` at `path`, every object on the way copied. */
function writePath(el: Rec, path: readonly string[], value: unknown): Rec {
  const [key, ...rest] = path as [string, ...string[]];
  if (rest.length === 0) return { ...el, [key]: value };
  const inner = el[key];
  return {
    ...el,
    [key]: writePath(
      inner && typeof inner === 'object' ? (inner as Rec) : {},
      rest,
      value
    ),
  };
}

/** The ids `el` names in the fields `fields`, each a dot path to an id
 *  or a list of ids.
 *  @internal */
export function idsInFields(el: unknown, fields: readonly string[]): Id[] {
  const out: Id[] = [];
  for (const field of fields) {
    const value = readPath(el, field.split('.'));
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value))
      for (const v of value) if (typeof v === 'string') out.push(v);
  }
  return out;
}

/**
 * `el` with every id it names in `fields` (dot paths to an id or a list
 * of ids) given by `to`: an id `to` gives undefined for is kept as
 * written. The same object when nothing changes.
 * @internal
 */
export function renameInFields<T extends object>(
  el: T,
  fields: readonly string[],
  to: (id: Id) => Id | undefined
): T {
  let out = el as unknown as Rec;
  for (const field of fields) {
    const path = field.split('.');
    const value = readPath(out, path);
    if (typeof value === 'string') {
      const next = to(value);
      if (next !== undefined && next !== value)
        out = writePath(out, path, next);
    } else if (Array.isArray(value)) {
      let changed = false;
      const next = value.map(v => {
        const n = typeof v === 'string' ? to(v) : undefined;
        if (n === undefined || n === v) return v;
        changed = true;
        return n;
      });
      if (changed) out = writePath(out, path, next);
    }
  }
  return out as unknown as T;
}
